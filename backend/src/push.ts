import { AlertType, pushText } from './alerts';
import { Context, PushMessage, PushProvider, PushResult } from './context';

const RETRY_SECONDS = [5, 30, 120, 600];

export function expoPush(fetchFn: typeof fetch, accessToken?: string): PushProvider {
  const post = async (path: string, body: unknown) => {
    const res = await fetchFn(`https://exp.host/--/api/v2/push/${path}`, {
      method: 'POST',
      signal: AbortSignal.timeout(15_000),
      headers: { 'Content-Type': 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Expo ${res.status}`);
    return ((await res.json()) as any).data;
  };
  const toResult = (t: any): PushResult =>
    t?.status === 'ok'
      ? { ok: true, id: t.id ?? '' }
      : { ok: false, error: t?.details?.error ?? t?.message ?? 'inconnue', permanent: t?.details?.error === 'DeviceNotRegistered' };
  return {
    send: async (messages) => ((await post('send', messages)) as any[]).map(toResult),
    receipts: async (ids) =>
      Object.fromEntries(Object.entries((await post('getReceipts', { ids })) as object).map(([k, v]) => [k, toResult(v)])),
  };
}

export async function runPush(ctx: Context): Promise<void> {
  const now = ctx.now();
  const lease = new Date(now.getTime() + 120_000);
  await ctx.db.query(
    `UPDATE push_jobs SET status='failed', last_error='expiré' WHERE status='pending' AND expires_at <= $1`, [now]);
  const claimed = await ctx.db.query(
    `UPDATE push_jobs SET next_attempt_at=$2, attempts=attempts+1 WHERE id IN (
       SELECT id FROM push_jobs WHERE status='pending' AND next_attempt_at <= $1 ORDER BY next_attempt_at LIMIT 100 FOR UPDATE SKIP LOCKED
     ) RETURNING id`, [now, lease]);
  if (claimed.length) {
    const jobs = await ctx.db.query(
      `SELECT j.id, j.attempts, j.push_token_id, t.token, a.id AS alert_id, a.child_id, a.type, a.zone_name, a.battery, a.occurred_at,
         c.name AS child_name, c.timezone
       FROM push_jobs j JOIN push_tokens t ON t.id=j.push_token_id JOIN alerts a ON a.id=j.alert_id JOIN children c ON c.id=a.child_id
       JOIN memberships m ON m.child_id=a.child_id AND m.user_id=t.user_id
       WHERE j.id = ANY($1::bigint[])`, [claimed.map((c) => c.id)]);
    let results: PushResult[];
    try {
      results = jobs.length ? await ctx.push.send(jobs.map((j): PushMessage => ({
        to: j.token, ...pushText(j as any), data: { alertId: j.alert_id, childId: j.child_id },
        sound: 'default', priority: 'high', channelId: (j.type as AlertType) === 'sos' ? 'sos' : 'alertes', ttl: 3600,
      }))) : [];
    } catch (e: any) {
      results = jobs.map(() => ({ ok: false, error: e.message, permanent: false }));
    }
    for (const [i, job] of jobs.entries()) await record(ctx, job, results[i], now);
    const known = new Set(jobs.map((j) => String(j.id)));
    const orphans = claimed.filter((c) => !known.has(String(c.id))).map((c) => c.id);
    if (orphans.length) await ctx.db.query(`UPDATE push_jobs SET status='failed', last_error='accès retiré' WHERE id = ANY($1::bigint[])`, [orphans]);
  }
  await checkReceipts(ctx, now);
}

async function record(ctx: Context, job: any, r: PushResult | undefined, now: Date) {
  if (r?.ok) {
    await ctx.db.query(`UPDATE push_jobs SET status='sent', ticket_id=$2, next_attempt_at=$3 WHERE id=$1`, [
      job.id, r.id, new Date(now.getTime() + 15 * 60_000)]);
    return;
  }
  if (r && r.permanent) {
    await ctx.db.query('DELETE FROM push_tokens WHERE id=$1', [job.push_token_id]);
    return;
  }
  const wait = RETRY_SECONDS[job.attempts - 1];
  await ctx.db.query('UPDATE push_jobs SET status=$2, last_error=$3, next_attempt_at=$4 WHERE id=$1', [
    job.id, wait === undefined ? 'failed' : 'pending', r?.error ?? 'réponse absente', new Date(now.getTime() + (wait ?? 0) * 1000)]);
}

async function checkReceipts(ctx: Context, now: Date) {
  const sent = await ctx.db.query(
    `SELECT id, ticket_id, push_token_id FROM push_jobs WHERE status='sent' AND next_attempt_at <= $1 LIMIT 300`, [now]);
  if (!sent.length) return;
  let receipts: Record<string, PushResult>;
  try {
    receipts = await ctx.push.receipts(sent.map((s) => s.ticket_id));
  } catch {
    return;
  }
  for (const s of sent) {
    const r = receipts[s.ticket_id];
    if (r && !r.ok && r.permanent) await ctx.db.query('DELETE FROM push_tokens WHERE id=$1', [s.push_token_id]);
    else await ctx.db.query('UPDATE push_jobs SET status=$2, last_error=$3 WHERE id=$1', [
      s.id, r && !r.ok ? 'failed' : 'delivered', r && !r.ok ? r.error : null]);
  }
}
