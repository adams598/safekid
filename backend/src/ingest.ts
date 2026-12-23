import { z } from 'zod';
import { createAlert } from './alerts';
import { Context, notifyMembers } from './context';
import { Queryable, Row } from './db';
import { Crossing, evaluateZone, Fix, MAX_USABLE_ACCURACY_M, ZoneState } from './geofence';

const DAY = 86_400_000;
/** Many trackers send valid satellite fixes without an accuracy; assume an ordinary one. */
const ASSUMED_GNSS_ACCURACY_M = 30;

export const pointSchema = z
  .object({
    t: z.iso.datetime({ offset: true }).optional(),
    ageS: z.number().min(0).optional(),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    acc: z.number().positive().nullish(),
    method: z.enum(['gnss', 'network', 'unknown']).default('unknown'),
    speed: z.number().min(0).nullish(),
    battery: z.number().min(0).max(100).nullish(),
  })
  .refine((p) => (p.t === undefined) !== (p.ageS === undefined))
  .refine((p) => p.lat !== 0 || p.lng !== 0);

export interface IngestInput {
  points: unknown[];
  battery?: number | null;
  sos?: { at: Date } | null;
}
export interface IngestResult {
  accepted: number;
  rejected: { index: number; reason: string }[];
  claimed: boolean;
  nextIntervalSec: number;
}
interface Clean { at: Date; lat: number; lng: number; acc: number | null; usable: Fix | null; speed: number | null; battery: number | null }

export const zoneStateOf = (z: Row): ZoneState => ({
  state: z.state, since: z.state_since, candidate: z.candidate, candidateCount: z.candidate_count, lastFixAt: z.last_fix_at,
});

export async function saveZoneState(q: Queryable, zoneId: string, s: ZoneState): Promise<void> {
  await q.query(
    'UPDATE zones SET state=$2, state_since=$3, candidate=$4, candidate_count=$5, last_fix_at=$6 WHERE id=$1',
    [zoneId, s.state, s.since, s.candidate, s.candidateCount, s.lastFixAt],
  );
}

export async function ingest(ctx: Context, deviceId: string, input: IngestInput): Promise<IngestResult> {
  const now = ctx.now();
  const result: IngestResult = { accepted: 0, rejected: [], claimed: false, nextIntervalSec: 60 };
  let childId: string | null = null;
  let alerted = false;

  await ctx.db.tx(async (q) => {
    const [device] = await q.query('SELECT * FROM devices WHERE id=$1 FOR UPDATE', [deviceId]);
    if (!device) return;
    result.nextIntervalSec = device.report_interval_s;
    childId = device.child_id;
    if (!childId) {
      await q.query('UPDATE devices SET last_seen_at=$2 WHERE id=$1', [deviceId, now]);
      return;
    }
    result.claimed = true;
    const child = childId;

    const points = cleanPoints(input.points, now, device.claimed_at, result);
    for (const p of points) {
      await q.query(
        `INSERT INTO positions (device_id, recorded_at, child_id, received_at, lat, lng, accuracy_m, speed_mps, battery)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING`,
        [deviceId, p.at, child, now, p.lat, p.lng, p.acc, p.speed, p.battery],
      );
    }
    result.accepted = points.length;

    const latest = points.at(-1);
    if (latest && (!device.last_fix_at || latest.at > device.last_fix_at)) {
      await q.query('UPDATE devices SET last_fix_at=$2, last_lat=$3, last_lng=$4, last_accuracy_m=$5 WHERE id=$1', [
        deviceId, latest.at, latest.lat, latest.lng, latest.acc,
      ]);
    }

    if (device.offline_since) {
      await resolveOpen(q, child, 'device_offline', now);
      alerted = true;
    }
    const newest = points.filter((p) => p.battery !== null).at(-1);
    const batteryRaw =
      input.battery ?? (newest && (!device.last_fix_at || newest.at > device.last_fix_at) ? newest.battery : null);
    const battery = batteryRaw == null ? null : Math.round(batteryRaw);
    let level: number | null = device.battery_alert_level;
    if (battery !== null) {
      const reached = battery <= 5 ? 5 : battery <= 20 ? 20 : null;
      if (battery >= 30 && level !== null) {
        level = null;
        await resolveOpen(q, child, 'battery_low', now);
      } else if (reached !== null && (level === null || reached < level)) {
        level = reached;
        await resolveOpen(q, child, 'battery_low', now);
        await createAlert(q, {
          childId: child, type: 'battery_low', battery, occurredAt: now, dedupeKey: `battery:${deviceId}:${reached}:${now.getTime()}`,
        }, now);
        alerted = true;
      }
    }
    await q.query(
      'UPDATE devices SET last_seen_at=$2, offline_since=NULL, battery=COALESCE($3::int, battery), battery_alert_level=$4 WHERE id=$1',
      [deviceId, now, battery, level],
    );

    if (await runZones(q, child, points, now, result)) alerted = true;

    if (input.sos && input.sos.at >= device.claimed_at) {
      const [open] = await q.query(
        `SELECT id FROM alerts WHERE child_id=$1 AND type='sos' AND resolved_at IS NULL AND created_at > $2`,
        [child, new Date(now.getTime() - 120_000)],
      );
      if (!open) {
        const id = await createAlert(q, {
          childId: child, type: 'sos', occurredAt: input.sos.at, dedupeKey: `sos:${deviceId}:${input.sos.at.getTime()}`,
          lat: latest?.lat ?? device.last_lat, lng: latest?.lng ?? device.last_lng,
        }, now);
        if (id) alerted = true;
      }
      result.nextIntervalSec = 10;
    }
  });

  if (childId) await notifyMembers(ctx, childId, alerted ? 'alert' : 'position');
  return result;
}

function cleanPoints(raw: unknown[], now: Date, claimedAt: Date, result: IngestResult): Clean[] {
  const out: Clean[] = [];
  raw.forEach((value, index) => {
    const reject = (reason: string) => result.rejected.push({ index, reason });
    const r = pointSchema.safeParse(value);
    if (!r.success) return reject('invalid');
    const p = r.data;
    const at = p.t ? new Date(p.t) : new Date(now.getTime() - p.ageS! * 1000);
    if (at.getTime() > now.getTime() + 5 * 60_000) return reject('future');
    if (at.getTime() < now.getTime() - 7 * DAY) return reject('too_old');
    if (at < claimedAt) return reject('before_claim');
    const accuracyM = p.acc ?? (p.method === 'gnss' ? ASSUMED_GNSS_ACCURACY_M : null);
    out.push({
      at, lat: p.lat, lng: p.lng, acc: p.acc ?? null, speed: p.speed ?? null,
      battery: p.battery == null ? null : Math.round(p.battery),
      usable: accuracyM !== null && accuracyM <= MAX_USABLE_ACCURACY_M ? { at, lat: p.lat, lng: p.lng, accuracyM } : null,
    });
  });
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

async function resolveOpen(q: Queryable, childId: string, type: string, now: Date, zoneId?: string) {
  await q.query(
    'UPDATE alerts SET resolved_at=$3 WHERE child_id=$1 AND type=$2 AND resolved_at IS NULL AND ($4::uuid IS NULL OR zone_id=$4)',
    [childId, type, now, zoneId ?? null],
  );
}

async function runZones(q: Queryable, childId: string, points: Clean[], now: Date, result: IngestResult): Promise<boolean> {
  const fixes = points.flatMap((p) => (p.usable ? [p.usable] : []));
  if (!fixes.length) return false;
  let alerted = false;
  const [prior] = await q.query(
    `SELECT recorded_at, lat, lng, accuracy_m FROM positions
     WHERE child_id=$1 AND recorded_at < $2 AND accuracy_m <= $3 ORDER BY recorded_at DESC LIMIT 1`,
    [childId, fixes[0]!.at, MAX_USABLE_ACCURACY_M],
  );
  const zones = await q.query('SELECT * FROM zones WHERE child_id=$1 AND active FOR UPDATE', [childId]);
  for (const z of zones) {
    const before = zoneStateOf(z);
    let state = before;
    let previous: Fix | null = prior
      ? { at: prior.recorded_at, lat: prior.lat, lng: prior.lng, accuracyM: prior.accuracy_m } : null;
    const crossings: { type: Crossing; fix: Fix }[] = [];
    for (const fix of fixes) {
      const r = evaluateZone({ lat: z.lat, lng: z.lng, radiusM: z.radius_m }, state, fix, previous);
      state = r.next;
      previous = fix;
      if (r.crossing) crossings.push({ type: r.crossing, fix });
    }
    await saveZoneState(q, z.id, state);
    if (state.candidate) result.nextIntervalSec = Math.min(result.nextIntervalSec, 10);

    for (const [i, c] of crossings.entries()) {
      await q.query('INSERT INTO zone_events (child_id, zone_name, type, occurred_at) VALUES ($1,$2,$3,$4)', [
        childId, z.name, c.type, c.fix.at,
      ]);
      if (c.type === 'zone_entry') await resolveOpen(q, childId, 'zone_exit', now, z.id);
      if (!(c.type === 'zone_exit' ? z.notify_exit : z.notify_entry)) continue;
      const last = i === crossings.length - 1;
      await createAlert(q, {
        childId, type: c.type, zoneId: z.id, zoneName: z.name, occurredAt: c.fix.at, lat: c.fix.lat, lng: c.fix.lng,
        dedupeKey: `${c.type}:${z.id}:${c.fix.at.getTime()}`, resolved: c.type === 'zone_entry',
        push: last && state.state !== before.state,
      }, now);
      alerted = true;
    }
    if (crossings.length) alerted = true;
    if (before.state === 'unknown' && state.state === 'inside') await resolveOpen(q, childId, 'zone_exit', now, z.id);
  }
  return alerted;
}
