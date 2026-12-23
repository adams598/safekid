export interface Point { lat: number; lng: number }
export interface Fix extends Point { at: Date; accuracyM: number }
export interface ZoneState {
  state: 'unknown' | 'inside' | 'outside';
  since: Date | null;
  candidate: string | null;
  candidateCount: number;
  lastFixAt: Date | null;
}
export type Crossing = 'zone_exit' | 'zone_entry';

export const MAX_USABLE_ACCURACY_M = 100;
const GLITCH_SPEED_MPS = 42;

export function distanceM(a: Point, b: Point): number {
  const rad = (x: number) => (x * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const unknownState = (): ZoneState => ({
  state: 'unknown', since: null, candidate: null, candidateCount: 0, lastFixAt: null,
});

/** A crossing needs two agreeing fixes, or one far outside that is not a GPS glitch. */
export function evaluateZone(
  zone: Point & { radiusM: number },
  current: ZoneState,
  fix: Fix,
  previous: Fix | null,
): { next: ZoneState; crossing: Crossing | null } {
  if (fix.accuracyM > MAX_USABLE_ACCURACY_M) return { next: current, crossing: null };
  if (current.lastFixAt && fix.at <= current.lastFixAt) return { next: current, crossing: null };

  const d = distanceM(zone, fix);
  const a = Math.max(fix.accuracyM, 10);
  const r = zone.radiusM;
  const observed =
    d >= r + Math.max(a, 25) ? 'outside' : d <= r - Math.min(a, r / 2) ? 'inside' : null;

  const seen = { ...current, lastFixAt: fix.at };
  if (!observed) return { next: seen, crossing: null };
  if (observed === current.state) {
    return { next: { ...seen, candidate: null, candidateCount: 0 }, crossing: null };
  }

  const count = current.candidate === observed ? current.candidateCount + 1 : 1;
  const seconds = previous ? Math.max(1, (fix.at.getTime() - previous.at.getTime()) / 1000) : 0;
  const glitch = previous !== null && distanceM(previous, fix) / seconds > GLITCH_SPEED_MPS;
  const farOutside = observed === 'outside' && !glitch && d >= r + Math.max(3 * a, 150);
  if (current.state !== 'unknown' && count < 2 && !farOutside) {
    return { next: { ...seen, candidate: observed, candidateCount: count }, crossing: null };
  }
  return {
    next: { state: observed, since: fix.at, candidate: null, candidateCount: 0, lastFixAt: fix.at },
    crossing: current.state === 'unknown' ? null : observed === 'outside' ? 'zone_exit' : 'zone_entry',
  };
}
