import { createAlert, queuePush } from './alerts';
import { Context, notifyMembers } from './context';
import { runPush } from './push';

const MIN = 60_000;
const DAY = 86_400_000;
const POSITION_DAYS = 100;
const ALERT_DAYS = 365;
const SOS_REPEATS = 5;

export async function checkSilentDevices(ctx: Context): Promise<void> {
  const now = ctx.now();
  const silent = await ctx.db.query(
    `SELECT id FROM devices WHERE child_id IS NOT NULL AND offline_since IS NULL AND last_seen_at IS NOT NULL
       AND last_seen_at < $1::timestamptz - make_interval(secs => GREATEST(report_interval_s * 3, 900))`, [now]);
  for (const { id } of silent) {
    const childId = await ctx.db.tx(async (q) => {
      const [d] = await q.query(
        `UPDATE devices SET offline_since=last_seen_at WHERE id=$1 AND offline_since IS NULL AND child_id IS NOT NULL
           AND last_seen_at < $2::timestamptz - make_interval(secs => GREATEST(report_interval_s * 3, 900))
         RETURNING child_id, last_seen_at, last_lat, last_lng`, [id, now]);
      if (!d) return null;
      await createAlert(q, {
        childId: d.child_id, type: 'device_offline', occurredAt: d.last_seen_at, lat: d.last_lat, lng: d.last_lng,
        dedupeKey: `offline:${id}:${d.last_seen_at.getTime()}`,
      }, now);
      return d.child_id as string;
    });
    if (childId) await notifyMembers(ctx, childId, 'alert');
  }
}

/** Nobody has reacted to an SOS: ring again every minute, a few times. */
export async function repeatSos(ctx: Context): Promise<void> {
  const now = ctx.now();
  const open = await ctx.db.query(
    `SELECT a.id, a.created_at FROM alerts a WHERE a.type='sos' AND a.resolved_at IS NULL AND a.created_at > $1
       AND NOT EXISTS (SELECT 1 FROM alert_acks k WHERE k.alert_id=a.id)`, [new Date(now.getTime() - (SOS_REPEATS + 1) * MIN)]);
  for (const a of open) {
    const round = Math.floor((now.getTime() - a.created_at.getTime()) / MIN);
    if (round >= 1 && round <= SOS_REPEATS) await queuePush(ctx.db, a.id, round, now);
  }
}

export async function purge(ctx: Context): Promise<void> {
  const now = ctx.now().getTime();
  const before = (days: number) => new Date(now - days * DAY);
  await ctx.db.query('DELETE FROM positions WHERE recorded_at < $1', [before(POSITION_DAYS)]);
  await ctx.db.query('DELETE FROM zone_events WHERE occurred_at < $1', [before(POSITION_DAYS)]);
  await ctx.db.query('DELETE FROM alerts WHERE occurred_at < $1', [before(ALERT_DAYS)]);
  await ctx.db.query('DELETE FROM sessions WHERE expires_at < $1', [before(0)]);
  await ctx.db.query('DELETE FROM password_resets WHERE expires_at < $1', [before(0)]);
  await ctx.db.query('DELETE FROM invitations WHERE expires_at < $1', [before(30)]);
}

export function startJobs(ctx: Context): () => void {
  const every = (ms: number, name: string, fn: () => Promise<void>) => {
    let running = false;
    return setInterval(async () => {
      if (running) return;
      running = true;
      try {
        await fn();
      } catch (e) {
        console.error(`Tâche ${name} :`, e);
      } finally {
        running = false;
      }
    }, ms);
  };
  const startedAt = Date.now();
  const timers = [
    every(2_000, 'push', () => runPush(ctx)),
    every(15_000, 'sos', () => repeatSos(ctx)),
    every(MIN, 'puces silencieuses', async () => {
      // After a restart, let chips report again before declaring them silent.
      if (Date.now() - startedAt > 15 * MIN) await checkSilentDevices(ctx);
    }),
    every(6 * 3_600_000, 'purge', () => purge(ctx)),
  ];
  return () => timers.forEach(clearInterval);
}
