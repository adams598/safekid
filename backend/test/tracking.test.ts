import { beforeEach, afterEach, expect, test } from 'vitest';
import { checkSilentDevices, purge, repeatSos } from '../src/jobs';
import { runPush } from '../src/push';
import { HOME, north, setup, World } from './helpers';

let w: World;
let mum: Awaited<ReturnType<World['user']>>;
let childId: string;
let chip: Awaited<ReturnType<World['chip']>>;
beforeEach(async () => {
  w = await setup();
  mum = await w.user('Marie');
  childId = await w.child(mum);
  chip = await w.chip(mum, childId);
  await w.home(mum, childId);
});
afterEach(() => w.ctx.db.close());
const child = async () => (await mum.call('get', `/api/children/${childId}`)).body.child;
const walk = async (...metres: number[]) => {
  for (const m of metres) {
    w.wait(60);
    expect((await chip.at(m)).status).toBe(200);
  }
};

test('leaving the zone alerts every parent once, and coming back closes it', async () => {
  const dad = await w.user('Paul');
  await w.join(mum, childId, dad);
  const tokens = [await w.push(mum), await w.push(dad)];
  await walk(0);
  expect((await child()).insideZones[0].name).toBe('Maison');
  await walk(200, 230, 300, 350);
  await runPush(w.ctx);
  await runPush(w.ctx);
  expect(w.state.pushed.map((p) => p.to).sort()).toEqual(tokens.sort());
  expect(w.state.pushed[0]!.title).toBe('Emma a quitté « Maison »');
  expect(w.state.pushed[0]!.body).toContain('09 h 03');
  expect(JSON.stringify(w.state.pushed)).not.toMatch(/3\.8|11\.5/);
  expect((await child()).insideZones).toEqual([]);

  const [alert] = await w.alerts(mum);
  await dad.call('post', `/api/alerts/${alert.id}/ack`);
  const seen = (await w.alerts(mum))[0];
  expect(seen).toMatchObject({ seen: false, resolvedAt: null });
  expect(seen.acks[0].name).toBe('Paul');

  await walk(20, 10);
  expect((await w.alerts(mum))[0].resolvedAt).not.toBeNull();
  await runPush(w.ctx);
  expect(w.state.pushed).toHaveLength(2);
});

test('strangers cannot see, acknowledge or resolve an alert', async () => {
  const other = await w.user('X');
  await walk(0, 400);
  const [a] = await w.alerts(mum);
  expect(await w.alerts(other)).toEqual([]);
  expect((await other.call('post', `/api/alerts/${a.id}/ack`)).status).toBe(404);
  expect((await other.call('post', `/api/alerts/${a.id}/resolve`)).status).toBe(404);
  await mum.call('post', `/api/alerts/${a.id}/resolve`);
  expect((await w.alerts(mum))[0]).toMatchObject({ resolvedBy: 'Marie', seen: true });
});

test('a buffered batch keeps real times, is not duplicated, and never moves the marker back', async () => {
  await walk(0);
  w.wait(1800);
  const batch = { points: [
    { ageS: 600, acc: 10, ...north(900) },
    { ageS: 1200, acc: 10, ...north(500) },
    { ageS: 1200, acc: 10, ...north(500) },
    { ageS: 60, acc: 10, lat: 'abc', lng: 999 },
    { ageS: 60, acc: 10, lat: 0, lng: 0 },
    { t: '2030-01-01T00:00:00Z', acc: 10, ...north(1) },
  ] };
  const r = await chip.send(batch);
  expect(r.body.rejected.map((x: any) => x.reason)).toEqual(['invalid', 'invalid', 'future']);
  const again = await chip.send(batch);
  expect(again.status).toBe(200);
  expect((await child()).position.lat).toBeCloseTo(north(900).lat, 6);
  const alerts = await w.alerts(mum);
  expect(alerts).toHaveLength(1);
  expect(new Date(alerts[0].occurredAt).getTime()).toBe(w.state.now.getTime() - 1200_000);
  await chip.send({ points: [{ ageS: 1500, acc: 10, ...HOME }] });
  expect((await child()).position.lat).toBeCloseTo(north(900).lat, 6);
  const [n] = await w.ctx.db.query('SELECT count(*)::int AS n FROM positions');
  expect(n!.n).toBe(4);
});

test('an exit and return while offline is recorded but does not ring', async () => {
  await w.push(mum);
  await walk(0);
  w.wait(3600);
  await chip.send({ points: [3000, 2900, 600, 500].map((ageS, i) => ({ ageS, acc: 10, ...north(i < 2 ? 500 : 0) })) });
  await runPush(w.ctx);
  expect(w.state.pushed).toEqual([]);
  expect((await w.alerts(mum))[0]).toMatchObject({ type: 'zone_exit' });
  expect((await w.alerts(mum))[0].resolvedAt).not.toBeNull();
});

test('SOS works without a position, ignores muting, and repeats until someone sees it', async () => {
  await w.push(mum);
  await mum.call('patch', `/api/children/${childId}/members/me`, { receivesAlerts: false });
  const r = await chip.send({ sos: {} });
  expect(r.body.nextIntervalSec).toBe(10);
  await chip.send({ sos: {} });
  const tick = async (s: number) => {
    w.wait(s);
    await repeatSos(w.ctx);
    await runPush(w.ctx);
  };
  await tick(0);
  expect(w.state.pushed).toHaveLength(1);
  await tick(61);
  await tick(5);
  expect(w.state.pushed).toHaveLength(2);
  await mum.call('post', `/api/alerts/${(await w.alerts(mum))[0].id}/ack`);
  await tick(61);
  expect(w.state.pushed).toHaveLength(2);
  expect((await w.alerts(mum)).filter((a) => a.type === 'sos')).toHaveLength(1);
});

test('a silent chip is reported once, then cleared when it speaks again', async () => {
  await walk(0);
  w.wait(14 * 60);
  await checkSilentDevices(w.ctx);
  expect(await w.alerts(mum)).toEqual([]);
  w.wait(2 * 60);
  await checkSilentDevices(w.ctx);
  await checkSilentDevices(w.ctx);
  expect((await w.alerts(mum)).map((a) => a.type)).toEqual(['device_offline']);
  expect((await child()).device.offlineSince).not.toBeNull();
  await walk(0);
  expect((await w.alerts(mum))[0].resolvedAt).not.toBeNull();
  expect((await child()).device.offlineSince).toBeNull();
});

test('battery warns at 20 and 5 only, and unknown stays unknown', async () => {
  await walk(0);
  expect((await child()).device.battery).toBeNull();
  for (const battery of [50, 19, 18, 21, 19, 4, 3, 90, 15]) {
    w.wait(60);
    await chip.at(0, { battery });
  }
  expect((await w.alerts(mum)).map((a) => a.battery).sort((a, b) => a - b)).toEqual([4, 15, 19]);
});

test('push: temporary failures are retried, dead phones forgotten, removed parents not told', async () => {
  const dad = await w.user('Paul');
  await w.join(mum, childId, dad);
  const t1 = await w.push(mum);
  await w.push(dad);
  await walk(0, 500);
  await mum.call('delete', `/api/children/${childId}/members/${dad.id}`);
  w.state.pushReply = () => ({ ok: false, error: 'busy', permanent: false });
  await runPush(w.ctx);
  w.state.pushReply = () => ({ ok: true, id: 'x' });
  w.wait(6);
  await runPush(w.ctx);
  expect(w.state.pushed.map((p) => p.to)).toEqual([t1, t1]);

  w.state.pushReply = () => ({ ok: false, error: 'DeviceNotRegistered', permanent: true });
  await chip.send({ sos: {} });
  await runPush(w.ctx);
  expect(await w.ctx.db.query('SELECT 1 AS x FROM push_tokens WHERE token=$1', [t1])).toEqual([]);
});

test('zones: size limits, editing does not raise a false alarm', async () => {
  const c = `/api/children/${childId}/zones`;
  const base = { name: 'École', kind: 'school', ...HOME };
  for (const bad of [{ radiusM: 50 }, { radiusM: -5 }, { radiusM: 200, lat: 400 }]) {
    expect((await mum.call('post', c, { ...base, ...bad })).status).toBe(400);
  }
  await walk(0);
  const z = (await mum.call('get', c)).body.zones[0];
  const moved = await mum.call('patch', `${c}/${z.id}`, north(5000));
  expect(moved.body.zone.state).toBe('outside');
  await walk(0, 0);
  expect(await w.alerts(mum)).toEqual([]);
  expect((await mum.call('patch', `${c}/${z.id}`, HOME)).body.zone.state).toBe('inside');
});

test('report uses the child’s local day and shows silent periods', async () => {
  w.state.now = new Date('2026-12-21T22:30:00Z');
  await chip.at(0);
  w.wait(3600);
  await chip.at(300);
  w.wait(3600);
  await chip.at(300);
  const { report } = (await mum.call('get', `/api/children/${childId}/report?from=2026-12-20T23:00:00Z&to=2026-12-27T23:00:00Z`)).body;
  expect(report.days.map((d: any) => d.date)).toEqual(['2026-12-21', '2026-12-22']);
  expect(report.days[1].silentMinutes).toBe(60);
  expect(report.totals.distanceM).toBeGreaterThan(290);
  expect(report.totals.distanceM).toBeLessThan(310);
});

test('directions use the stored position and keep the key on the server', async () => {
  const ask = () => mum.call('post', `/api/children/${childId}/directions`, { origin: north(1000), mode: 'walk' });
  expect((await ask()).status).toBe(409);
  await walk(0);
  w.state.fetchReply = () => Response.json({ routes: [{ distanceMeters: 1200, duration: '900s', polyline: { encodedPolyline: 'abc' },
    legs: [{ steps: [{ distanceMeters: 100, navigationInstruction: { instructions: 'Tournez à droite', maneuver: 'TURN_RIGHT' } }] }] }] });
  const r = await ask();
  expect(r.body.route).toMatchObject({ distanceM: 1200, durationS: 900, steps: [{ text: 'Tournez à droite' }] });
  expect(JSON.parse(w.state.fetches[0]!.init.body)).toMatchObject({ travelMode: 'WALK', destination: { location: { latLng: { latitude: HOME.lat } } } });
  expect(JSON.stringify(r.body)).not.toContain('"k"');
});

test('old positions are erased', async () => {
  await walk(0, 500);
  w.wait(101 * 86400);
  await purge(w.ctx);
  expect((await w.ctx.db.query('SELECT count(*)::int AS n FROM positions'))[0]!.n).toBe(0);
  expect(await w.alerts(mum)).toHaveLength(1);
});
