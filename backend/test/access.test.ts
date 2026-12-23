import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { GATEWAY, setup, World } from './helpers';

let w: World;
beforeAll(async () => void (w = await setup()));

describe('accounts', () => {
  test('malformed input is refused and never stops the server', async () => {
    const anon = w.as();
    for (const body of [{ email: 1 }, { fullName: {}, phone: [], password: 5 }, null, 'x']) {
      expect((await anon('post', '/api/auth/register', body as any)).status).toBe(400);
      expect((await anon('post', '/api/auth/login', body as any)).status).toBe(400);
    }
    const broken = await request(w.app).post('/api/auth/login').set('Content-Type', 'application/json').send('{oops');
    expect(broken.status).toBe(400);
    expect(JSON.stringify(broken.body)).not.toContain('node_modules');
    expect((await anon('get', '/health')).status).toBe(200);
  });

  test('sign in by phone or email, whatever the formatting', async () => {
    await w.user('Awa', { phone: '+237 677 11 22 33', email: 'Awa@Example.cm' });
    for (const login of ['+237677112233', '00237 677-11-22-33', 'AWA@example.CM']) {
      expect((await w.as()('post', '/api/auth/login', { login, password: 'motdepasse' })).status).toBe(200);
    }
    const dup = await w.as()('post', '/api/auth/register', { fullName: 'X', phone: '+237677112233', password: 'motdepasse', country: 'CM' });
    expect(dup.status).toBe(409);
    expect(dup.body.message).toContain('téléphone');
  });

  test('guessing passwords is blocked', async () => {
    const u = await w.user('Cible');
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) codes.push((await w.as(undefined, '9.9.9.9')('post', '/api/auth/login', { login: u.phone, password: 'non' })).status);
    expect(codes.slice(0, 10)).toEqual(Array(10).fill(401));
    expect(codes.at(-1)).toBe(429);
  });

  test('forgotten password: one-time code, and old sessions end', async () => {
    const u = await w.user('Oubli');
    expect((await w.as()('post', '/api/auth/forgot', { email: 'inconnu@example.cm' })).body).toEqual({ ok: true });
    await w.as()('post', '/api/auth/forgot', { email: u.email });
    const code = /: ([A-Z0-9]{10})/.exec(w.state.mails.at(-1)!.text)![1];
    expect((await w.as()('post', '/api/auth/reset', { code, password: 'nouveaupass' })).status).toBe(200);
    expect((await w.as()('post', '/api/auth/reset', { code, password: 'encoreautre' })).status).toBe(400);
    expect((await u.call('get', '/api/me')).status).toBe(401);
    expect((await w.as()('post', '/api/auth/login', { login: u.phone, password: 'nouveaupass' })).status).toBe(200);
  });

  test('a lost phone can be signed out from another one', async () => {
    const u = await w.user('Deux');
    const second = (await w.as()('post', '/api/auth/login', { login: u.phone, password: 'motdepasse', deviceLabel: 'Tablette' })).body.token;
    const sessions = (await u.call('get', '/api/me/sessions')).body.sessions;
    const tablet = sessions.find((s: any) => s.label === 'Tablette');
    expect((await u.call('delete', `/api/me/sessions/${tablet.id}`)).status).toBe(200);
    expect((await w.as(second)('get', '/api/me')).status).toBe(401);
    expect((await u.call('get', '/api/me')).status).toBe(200);
  });
});

test('access matrix: every child route, for every role', async () => {
  const mum = await w.user('Maman');
  const dad = await w.user('Papa');
  const stranger = await w.user('Inconnu');
  const childId = await w.child(mum);
  await w.chip(mum, childId);
  const zone = await w.home(mum, childId);
  await w.join(mum, childId, dad);
  const c = `/api/children/${childId}`;
  const period = '?from=2026-12-01T00:00:00Z&to=2026-12-22T00:00:00Z';
  const routes: [any, string, any, number][] = [
    ['get', c, undefined, 200],
    ['get', `${c}/zones`, undefined, 200],
    ['get', `${c}/members`, undefined, 200],
    ['get', `${c}/positions${period}`, undefined, 200],
    ['get', `${c}/report${period}`, undefined, 200],
    ['patch', `${c}/members/me`, { receivesAlerts: true }, 200],
    ['patch', c, { name: 'Volé' }, 403],
    ['post', `${c}/zones`, { name: 'X', kind: 'home', lat: 1, lng: 1, radiusM: 200 }, 403],
    ['patch', `${c}/zones/${zone.id}`, { active: false }, 403],
    ['delete', `${c}/zones/${zone.id}`, undefined, 403],
    ['post', `${c}/device`, { code: 'ABC' }, 403],
    ['delete', `${c}/device`, undefined, 403],
    ['post', `${c}/invitations`, { label: 'Y' }, 403],
    ['post', `${c}/transfer`, { userId: dad.id }, 403],
    ['delete', `${c}/members/${mum.id}`, undefined, 403],
    ['delete', c, undefined, 403],
  ];
  for (const [method, path, body, secondary] of routes) {
    expect([method, path, (await w.as()(method, path, body)).status]).toEqual([method, path, 401]);
    expect([method, path, (await stranger.call(method, path, body)).status]).toEqual([method, path, 404]);
    expect([method, path, (await dad.call(method, path, body)).status]).toEqual([method, path, secondary]);
  }
  expect((await stranger.call('get', '/api/children')).body.children).toEqual([]);

  await mum.call('delete', `${c}/members/${dad.id}`);
  for (const [method, path, body] of routes) {
    expect([method, path, (await dad.call(method, path, body)).status]).toEqual([method, path, 404]);
  }
});

test('extra fields cannot change ownership', async () => {
  const mum = await w.user('M');
  const id = await w.child(mum);
  await mum.call('patch', `/api/children/${id}`, { name: 'Léa', id: 'x', role: 'secondary', userId: 'y' });
  const c = (await mum.call('get', `/api/children/${id}`)).body.child;
  expect(c).toMatchObject({ id, name: 'Léa', role: 'primary' });
});

describe('family', () => {
  test('invitation: preview, decline, single use, expiry', async () => {
    const mum = await w.user('Marie');
    const id = await w.child(mum, 'Paul');
    const invite = async () => (await mum.call('post', `/api/children/${id}/invitations`, { label: 'Mamie' })).body.code as string;
    const gran = await w.user('Mamie');
    const first = await invite();
    const spoken = `${first.slice(0, 4).toLowerCase()}-${first.slice(4)}`;
    expect((await gran.call('post', '/api/invitations/preview', { code: spoken })).body).toEqual({ childName: 'Paul', invitedBy: 'Marie' });
    await gran.call('post', '/api/invitations/decline', { code: first });
    expect((await gran.call('post', '/api/invitations/accept', { code: first })).status).toBe(404);
    expect((await mum.call('get', `/api/children/${id}/members`)).body.invitations[0].status).toBe('declined');

    const second = await invite();
    expect((await gran.call('post', '/api/invitations/accept', { code: second })).status).toBe(200);
    const other = await w.user('Autre');
    expect((await other.call('post', '/api/invitations/accept', { code: second })).status).toBe(404);

    const third = await invite();
    const saved = w.state.now;
    w.wait(8 * 86400);
    expect((await other.call('post', '/api/invitations/accept', { code: third })).status).toBe(404);
    w.state.now = saved;
  });

  test('responsibility can be handed over, then the former parent may leave', async () => {
    const mum = await w.user('A');
    const dad = await w.user('B');
    const id = await w.child(mum);
    await w.join(mum, id, dad);
    expect((await mum.call('delete', `/api/children/${id}/members/me`)).status).toBe(409);
    expect((await mum.call('post', `/api/children/${id}/transfer`, { userId: dad.id })).status).toBe(200);
    expect((await mum.call('delete', `/api/children/${id}/members/me`)).status).toBe(200);
    expect((await dad.call('get', `/api/children/${id}`)).body.child.role).toBe('primary');
  });
});

describe('chip identity', () => {
  test('wrong secret, wrong gateway secret and parent tokens are refused', async () => {
    const mum = await w.user('C');
    const id = await w.child(mum);
    const chip = await w.chip(mum, id);
    const post = (h: string) => request(w.app).post('/device/v1/positions').set('Authorization', h).send({ points: [] });
    expect((await post(`Device ${chip.serial}:nope`)).status).toBe(401);
    expect((await post(`Bearer ${mum.token}`)).status).toBe(401);
    expect((await request(w.app).post('/internal/traccar').set('X-Gateway-Secret', 'nope').send({})).status).toBe(401);
  });

  test('a chip belongs to one child, and a resold chip reveals nothing', async () => {
    const mum = await w.user('D');
    const thief = await w.user('E');
    const id = await w.child(mum);
    const chip = await w.chip(mum, id);
    await chip.at(0);
    const theirs = await w.child(thief);
    expect((await thief.call('post', `/api/children/${theirs}/device`, { code: chip.claimCode })).status).toBe(409);
    await mum.call('delete', `/api/children/${id}/device`);
    w.wait(60);
    expect((await thief.call('post', `/api/children/${theirs}/device`, { code: chip.claimCode })).body.child.position).toBeNull();
    w.wait(60);
    const late = await chip.send({ points: [{ ageS: 30, acc: 10, lat: 3.85, lng: 11.5 }] });
    expect(late.body.accepted).toBe(1);
    const old = await chip.send({ points: [{ ageS: 300, acc: 10, lat: 3.85, lng: 11.5 }] });
    expect(old.body.rejected).toEqual([{ index: 0, reason: 'before_claim' }]);
  });
});

test('deleting a child or an account leaves no trace of positions', async () => {
  const mum = await w.user('F');
  const a = await w.child(mum);
  const b = await w.child(mum, 'Paul');
  const chipA = await w.chip(mum, a);
  const chipB = await w.chip(mum, b);
  await chipA.at(0);
  await chipB.at(0);
  const left = async (serial: string, childId: string) => {
    const [p] = await w.ctx.db.query('SELECT count(*)::int AS n FROM positions WHERE child_id=$1', [childId]);
    const [d] = await w.ctx.db.query('SELECT last_lat, child_id FROM devices WHERE serial=$1', [serial]);
    return { positions: p!.n, ...d };
  };
  await mum.call('delete', `/api/children/${a}`);
  expect(await left(chipA.serial, a)).toEqual({ positions: 0, last_lat: null, child_id: null });
  expect((await mum.call('post', '/api/me/delete', { password: 'faux' })).status).toBe(403);
  expect((await mum.call('post', '/api/me/delete', { password: 'motdepasse' })).status).toBe(200);
  expect(await left(chipB.serial, b)).toEqual({ positions: 0, last_lat: null, child_id: null });
  expect(await w.ctx.db.query('SELECT id FROM users WHERE id=$1', [mum.id])).toEqual([]);
});

test('gateway: a commercial tracker frame becomes a position, battery and SOS', async () => {
  const mum = await w.user('G');
  const id = await w.child(mum);
  const chip = await w.chip(mum, id);
  const frame = (attributes: object, extra: object = {}) =>
    request(w.app).post('/internal/traccar').set('X-Gateway-Secret', GATEWAY).send({
      device: { uniqueId: chip.serial },
      position: { fixTime: '2026-12-21T09:00:00.000+01:00', latitude: 3.85, longitude: 11.5, valid: true, accuracy: 0, speed: 2, attributes, ...extra },
    });
  w.state.now = new Date('2026-12-21T08:00:30Z');
  await w.ctx.db.query('UPDATE devices SET claimed_at=$1', [new Date('2026-12-21T07:00:00Z')]);
  expect((await frame({ batteryLevel: 64, alarm: 'sos' })).body.accepted).toBe(1);
  const c = (await mum.call('get', `/api/children/${id}`)).body.child;
  expect(c.device.battery).toBe(64);
  expect(c.position).toMatchObject({ lat: 3.85, lng: 11.5, accuracyM: null, at: '2026-12-21T08:00:00.000Z' });
  expect((await w.alerts(mum)).map((a) => a.type)).toEqual(['sos']);
});
