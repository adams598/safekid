import { expect, test } from 'vitest';
import { evaluateZone, Fix, unknownState } from '../src/geofence';

const zone = { lat: 4.05, lng: 9.7, radiusM: 150 };
const at = (m: number, s: number, accuracyM = 15): Fix => ({ lat: 4.05 + m / 111195, lng: 9.7, at: new Date(s * 1000), accuracyM });
function run(fixes: Fix[]) {
  let state = unknownState();
  let previous: Fix | null = null;
  const events: string[] = [];
  for (const f of fixes) {
    const r = evaluateZone(zone, state, f, previous);
    state = r.next;
    if (r.crossing) events.push(`${r.crossing}@${f.at.getTime() / 1000}`);
    if (f.accuracyM <= 100 && (!previous || f.at > previous.at)) previous = f;
  }
  return { events, state: state.state };
}

test('walking out raises one exit, coming back one entry', () => {
  expect(run([0, 60, 120, 190, 230, 260, 120, 20].map((m, i) => at(m, i * 60))).events).toEqual(['zone_exit@240', 'zone_entry@420']);
});
test('a car leaving fast is caught at the first distant fix', () => {
  expect(run([at(0, 0), at(900, 60)]).events).toEqual(['zone_exit@60']);
});
test('a one-off GPS jump is ignored', () => {
  expect(run([at(0, 0), at(900, 10), at(5, 20), at(0, 30)]).events).toEqual([]);
});
test('an imprecise position never changes anything', () => {
  expect(run([at(0, 0), at(5000, 60, 800), at(5000, 120, 800)])).toEqual({ events: [], state: 'inside' });
});
test('late and repeated positions are ignored', () => {
  expect(run([at(0, 0), at(10, 300), at(400, 100), at(400, 120), at(190, 360), at(190, 360)]).events).toEqual([]);
});
test('a child sitting near the edge causes almost no false alarm', () => {
  let seed = 1;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const noise = () => (Array.from({ length: 6 }, rnd).reduce((a, b) => a + b) - 3) / Math.sqrt(0.5);
  let events = 0;
  const DAYS = 100;
  for (let d = 0; d < DAYS; d++) events += run(Array.from({ length: 480 }, (_, i) => at(140 + noise() * 15, i * 60, 20))).events.length;
  expect(events / DAYS).toBeLessThan(1);
});
