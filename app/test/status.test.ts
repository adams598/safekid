import { Alert, Child } from '../src/api/types';
import { COUNTRIES, internationalPhone } from '../src/lib/countries';
import { decodePolyline } from '../src/lib/polyline';
import { reportHtml } from '../src/lib/reportHtml';
import { describe as words, freshness } from '../src/lib/status';

const now = new Date('2026-12-23T12:00:00Z').getTime();
const before = (min: number) => new Date(now - min * 60_000).toISOString();
const child = (min: number, over: Partial<Child> = {}): Child => ({
  id: 'c', name: 'Emma', birthYear: null, color: '#000', role: 'primary', receivesAlerts: true, zoneCount: 1,
  insideZones: [{ id: 'z', name: 'Maison', kind: 'home' }],
  device: { serialEnd: '1', battery: 80, lastSeenAt: before(min), offlineSince: null, intervalSec: 60 },
  position: { lat: 1, lng: 1, accuracyM: 10, at: before(min) }, ...over,
});

test('a place is shown only when the position is recent', () => {
  expect(words(child(1), [], now).title).toBe('À la maison');
  expect(words(child(10), [], now).title).not.toContain('maison');
  expect(words(child(45), [], now).title).toBe('Pas de nouvelles depuis 45 min');
});
test('a silent chip is never shown as recent', () => {
  const c = child(1);
  c.device!.offlineSince = before(5);
  expect(freshness(c, now)).toBe('lost');
});
test('missing chip and missing position are stated', () => {
  expect(freshness(child(1, { device: null }), now)).toBe('no_device');
  expect(freshness(child(1, { position: null }), now)).toBe('waiting');
});
test('SOS wins over everything else', () => {
  const sos = { id: 'a', childId: 'c', type: 'sos', resolvedAt: null } as Alert;
  expect(words(child(1), [sos], now).tone).toBe('danger');
});
test('phone numbers become international', () => {
  const by = (code: string) => COUNTRIES.find((c) => c.code === code)!;
  expect(internationalPhone(by('CM'), '677 00 11 22')).toBe('+237677001122');
  expect(internationalPhone(by('CM'), '237677001122')).toBe('+237677001122');
  expect(internationalPhone(by('FR'), '06 12 34 56 78')).toBe('+33612345678');
  expect(internationalPhone(by('CG'), '06 612 34 56')).toBe('+242066123456');
  expect(internationalPhone(by('CM'), '699 45 67')).toBeNull();
  expect(internationalPhone(by('CM'), '+33 6 12 34 56 78')).toBe('+33612345678');
});
test('decodes a route line', () => {
  expect(decodePolyline('_p~iF~ps|U_ulLnnqC')).toEqual([{ lat: 38.5, lng: -120.2 }, { lat: 40.7, lng: -120.95 }]);
});
test('names cannot inject code in the PDF', () => {
  const html = reportHtml({ childName: '<img src=x>', from: before(60), to: before(0), totals: { distanceM: 0, alerts: 0, daysWithData: 0 }, days: [] }, 'Semaine');
  expect(html).not.toContain('<img');
});
