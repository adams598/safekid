import { Context } from './context';
import { distanceM } from './geofence';

const GAP_MIN = 30;

export async function buildReport(ctx: Context, childId: string, from: Date, to: Date) {
  const [child] = await ctx.db.query('SELECT name, timezone FROM children WHERE id=$1', [childId]);
  const tz: string = child!.timezone;
  const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
  const dayOf = (d: Date) => dayFormat.format(d);

  const positions = await ctx.db.query(
    'SELECT lat, lng, accuracy_m, recorded_at FROM positions WHERE child_id=$1 AND recorded_at >= $2 AND recorded_at < $3 ORDER BY recorded_at',
    [childId, from, to],
  );
  const events = await ctx.db.query(
    'SELECT zone_name AS "zoneName", type, occurred_at AS at FROM zone_events WHERE child_id=$1 AND occurred_at >= $2 AND occurred_at < $3 ORDER BY occurred_at',
    [childId, from, to],
  );
  const alerts = await ctx.db.query(
    `SELECT type, occurred_at FROM alerts WHERE child_id=$1 AND occurred_at >= $2 AND occurred_at < $3 AND type <> 'zone_entry'`,
    [childId, from, to],
  );

  interface Day { date: string; firstAt: Date | null; lastAt: Date | null; distanceM: number; silentMinutes: number; alerts: number; events: unknown[] }
  const days = new Map<string, Day>();
  const day = (d: Date) => {
    const date = dayOf(d);
    let v = days.get(date);
    if (!v) days.set(date, (v = { date, firstAt: null, lastAt: null, distanceM: 0, silentMinutes: 0, alerts: 0, events: [] }));
    return v;
  };

  let anchor: { lat: number; lng: number } | null = null;
  let previousAt: Date | null = null;
  for (const p of positions) {
    const d = day(p.recorded_at);
    d.firstAt ??= p.recorded_at;
    d.lastAt = p.recorded_at;
    if (previousAt) {
      const minutes = (p.recorded_at.getTime() - previousAt.getTime()) / 60_000;
      if (minutes > GAP_MIN && dayOf(previousAt) === d.date) d.silentMinutes += Math.round(minutes);
    }
    previousAt = p.recorded_at;
    if (p.accuracy_m !== null && p.accuracy_m > 100) continue;
    if (!anchor) anchor = p as any;
    else {
      // Ignore GPS wobble: only count a move once it exceeds the measurement error.
      const moved = distanceM(anchor, p as any);
      if (moved > Math.max(50, 2 * (p.accuracy_m ?? 30))) {
        d.distanceM += Math.round(moved);
        anchor = p as any;
      }
    }
  }
  for (const e of events) day(e.at).events.push(e);
  for (const a of alerts) day(a.occurred_at).alerts++;

  const list = [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
  return {
    childName: child!.name, timezone: tz, from, to,
    totals: {
      distanceM: list.reduce((s, d) => s + d.distanceM, 0),
      alerts: alerts.length,
      daysWithData: list.filter((d) => d.firstAt).length,
    },
    days: list,
  };
}
