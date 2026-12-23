import { Request, Router } from 'express';
import { z } from 'zod';
import { limiter } from './auth';
import { Context, notifyMembers } from './context';
import { normalizeCode, randomCode, sha256 } from './crypto';
import { releaseDevices } from './devices';
import { evaluateZone, unknownState } from './geofence';
import { forbidden, HttpError, idParam, notFound, parse } from './http';
import { saveZoneState } from './ingest';
import { buildReport } from './report';
import { computeRoute } from './routing';

const POLICY_VERSION = '2026-12';
const COLORS = ['#5B4B9A', '#0F6E84', '#9A3F73', '#4A5B8C', '#7A5230', '#3D6B8F'];
const TIMEZONES: Record<string, string> = {
  CM: 'Africa/Douala', GA: 'Africa/Libreville', CG: 'Africa/Brazzaville', CD: 'Africa/Kinshasa', TD: 'Africa/Ndjamena',
  CF: 'Africa/Bangui', GQ: 'Africa/Malabo', CI: 'Africa/Abidjan', SN: 'Africa/Dakar', FR: 'Europe/Paris', BE: 'Europe/Brussels',
  CH: 'Europe/Zurich', LU: 'Europe/Luxembourg', DE: 'Europe/Berlin', ES: 'Europe/Madrid', IT: 'Europe/Rome', PT: 'Europe/Lisbon',
  NL: 'Europe/Amsterdam', GB: 'Europe/London', MA: 'Africa/Casablanca', TN: 'Africa/Tunis', DZ: 'Africa/Algiers',
};

const validTimezone = (tz: string) => {
  try {
    return Boolean(new Intl.DateTimeFormat('fr', { timeZone: tz }));
  } catch {
    return false;
  }
};
const childName = z.string().trim().min(1, 'Indiquez le prénom de l’enfant.').max(40, 'Ce prénom est trop long.');
const birthYear = z.number().int().min(1990).max(2100).nullable();
const zoneFields = {
  name: z.string().trim().min(1, 'Donnez un nom à ce lieu.').max(40, 'Ce nom est trop long.'),
  kind: z.enum(['home', 'school', 'family', 'other']),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  radiusM: z.number().int().min(100, 'La taille minimale est de 100 mètres.').max(10_000),
  notifyExit: z.boolean(),
  notifyEntry: z.boolean(),
  active: z.boolean(),
};
const zoneCreate = z.object({
  ...zoneFields,
  notifyExit: zoneFields.notifyExit.default(true),
  notifyEntry: zoneFields.notifyEntry.default(false),
  active: zoneFields.active.default(true),
});
const ZONE_COLUMNS = `id, child_id AS "childId", name, kind, lat, lng, radius_m AS "radiusM", notify_exit AS "notifyExit",
  notify_entry AS "notifyEntry", active, state, state_since AS "stateSince"`;

export interface Membership { role: 'primary' | 'secondary'; childId: string }

export async function requireChild(ctx: Context, req: Request, childId: string, role?: 'primary'): Promise<Membership> {
  const [m] = await ctx.db.query('SELECT role FROM memberships WHERE child_id=$1 AND user_id=$2', [childId, req.auth.userId]);
  if (!m) throw notFound();
  if (role && m.role !== role) throw forbidden();
  return { role: m.role, childId };
}

async function listChildren(ctx: Context, userId: string, only?: string) {
  const rows = await ctx.db.query(
    `SELECT c.id, c.name, c.birth_year AS "birthYear", c.color, c.timezone, m.role, m.receives_alerts AS "receivesAlerts",
       d.id AS did, d.serial, d.battery, d.last_seen_at, d.offline_since, d.report_interval_s, d.last_fix_at, d.last_lat, d.last_lng, d.last_accuracy_m,
       (SELECT COALESCE(json_agg(json_build_object('id', z.id, 'name', z.name, 'kind', z.kind)), '[]'::json)
          FROM zones z WHERE z.child_id=c.id AND z.active AND z.state='inside') AS "insideZones",
       (SELECT count(*)::int FROM zones z WHERE z.child_id=c.id) AS "zoneCount"
     FROM memberships m JOIN children c ON c.id=m.child_id LEFT JOIN devices d ON d.child_id=c.id
     WHERE m.user_id=$1 AND ($2::uuid IS NULL OR c.id=$2) ORDER BY c.created_at, c.id`,
    [userId, only ?? null],
  );
  return rows.map((r) => ({
    id: r.id, name: r.name, birthYear: r.birthYear, color: r.color, timezone: r.timezone, role: r.role,
    receivesAlerts: r.receivesAlerts, insideZones: r.insideZones, zoneCount: r.zoneCount,
    device: r.did
      ? { serialEnd: r.serial.slice(-4), battery: r.battery, lastSeenAt: r.last_seen_at, offlineSince: r.offline_since, intervalSec: r.report_interval_s }
      : null,
    position: r.last_fix_at ? { lat: r.last_lat, lng: r.last_lng, accuracyM: r.last_accuracy_m, at: r.last_fix_at } : null,
  }));
}

export function childrenRouter(ctx: Context): Router {
  const r = Router();
  const one = async (req: Request, id: string) => (await listChildren(ctx, req.auth.userId, id))[0];

  r.get('/', async (req, res) => {
    res.json({ children: await listChildren(ctx, req.auth.userId), serverTime: ctx.now() });
  });

  r.post('/', async (req, res) => {
    const b = parse(z.object({
      name: childName,
      birthYear: birthYear.optional(),
      guardianConfirmed: z.literal(true, 'Vous devez confirmer que vous êtes responsable de cet enfant.'),
      timezone: z.string().max(60).refine(validTimezone).optional(),
    }), req.body);
    const id = await ctx.db.tx(async (q) => {
      const [u] = await q.query('SELECT country FROM users WHERE id=$1', [req.auth.userId]);
      const [n] = await q.query('SELECT count(*)::int AS n FROM memberships WHERE user_id=$1', [req.auth.userId]);
      if (n!.n >= 20) throw new HttpError(409, 'limit', 'Vous avez atteint le nombre maximum d’enfants.');
      const [c] = await q.query('INSERT INTO children (name, birth_year, color, timezone) VALUES ($1,$2,$3,$4) RETURNING id', [
        b.name, b.birthYear ?? null, COLORS[n!.n % COLORS.length], b.timezone ?? TIMEZONES[u!.country] ?? 'Africa/Douala',
      ]);
      await q.query(`INSERT INTO memberships (child_id, user_id, role) VALUES ($1,$2,'primary')`, [c!.id, req.auth.userId]);
      await q.query('INSERT INTO consents (child_id, user_id, policy_version, accepted_at) VALUES ($1,$2,$3,$4)', [
        c!.id, req.auth.userId, POLICY_VERSION, ctx.now(),
      ]);
      return c!.id as string;
    });
    res.status(201).json({ child: await one(req, id) });
  });

  r.get('/:id', async (req, res) => {
    const { childId } = await requireChild(ctx, req, idParam(req));
    res.json({ child: await one(req, childId), serverTime: ctx.now() });
  });

  r.patch('/:id', async (req, res) => {
    const { childId } = await requireChild(ctx, req, idParam(req), 'primary');
    const b = parse(z.object({ name: childName.optional(), birthYear: birthYear.optional() }), req.body);
    await ctx.db.query('UPDATE children SET name=COALESCE($2,name), birth_year=CASE WHEN $3::bool THEN $4::int ELSE birth_year END WHERE id=$1', [
      childId, b.name ?? null, b.birthYear !== undefined, b.birthYear ?? null,
    ]);
    await notifyMembers(ctx, childId, 'child');
    res.json({ child: await one(req, childId) });
  });

  r.delete('/:id', async (req, res) => {
    const { childId } = await requireChild(ctx, req, idParam(req), 'primary');
    const members = await ctx.db.query('SELECT user_id FROM memberships WHERE child_id=$1', [childId]);
    await ctx.db.tx(async (q) => {
      await releaseDevices(q, [childId]);
      await q.query('DELETE FROM children WHERE id=$1', [childId]);
    });
    ctx.notifyUsers(members.map((m) => m.user_id), { childId, reason: 'membership' });
    res.json({ ok: true });
  });

  // ── Puce ──
  r.post('/:id/device', limiter(20, 15, (req) => `claim|${req.auth.userId}`), async (req, res) => {
    const { childId } = await requireChild(ctx, req, idParam(req), 'primary');
    const b = parse(z.object({ code: z.string().max(60) }), req.body);
    await ctx.db.tx(async (q) => {
      const [d] = await q.query('SELECT id, child_id FROM devices WHERE claim_code_hash=$1 FOR UPDATE', [sha256(normalizeCode(b.code))]);
      if (!d) throw new HttpError(404, 'unknown_code', 'Ce code n’existe pas. Vérifiez-le sur la boîte de la puce.');
      if (d.child_id === childId) return;
      if (d.child_id) throw new HttpError(409, 'device_taken', 'Cette puce est déjà utilisée pour un autre enfant.');
      await releaseDevices(q, [childId]);
      await q.query('UPDATE devices SET child_id=$2, claimed_at=$3, last_seen_at=NULL WHERE id=$1', [d.id, childId, ctx.now()]);
      await q.query(`UPDATE zones SET state='unknown', state_since=NULL, candidate=NULL, candidate_count=0, last_fix_at=NULL WHERE child_id=$1`, [childId]);
    });
    await notifyMembers(ctx, childId, 'child');
    res.json({ child: await one(req, childId) });
  });

  r.delete('/:id/device', async (req, res) => {
    const { childId } = await requireChild(ctx, req, idParam(req), 'primary');
    await ctx.db.tx(async (q) => {
      await releaseDevices(q, [childId]);
      await q.query(`UPDATE zones SET state='unknown', state_since=NULL, candidate=NULL, candidate_count=0, last_fix_at=NULL WHERE child_id=$1`, [childId]);
      await q.query(`UPDATE alerts SET resolved_at=$2 WHERE child_id=$1 AND resolved_at IS NULL AND type IN ('device_offline','battery_low')`, [childId, ctx.now()]);
    });
    await notifyMembers(ctx, childId, 'child');
    res.json({ child: await one(req, childId) });
  });

  // ── Lieux ──
  r.get('/:id/zones', async (req, res) => {
    const { childId } = await requireChild(ctx, req, idParam(req));
    res.json({ zones: await ctx.db.query(`SELECT ${ZONE_COLUMNS} FROM zones WHERE child_id=$1 ORDER BY name`, [childId]) });
  });

  r.post('/:id/zones', async (req, res) => {
    const { childId } = await requireChild(ctx, req, idParam(req), 'primary');
    const b = parse(zoneCreate, req.body);
    const [n] = await ctx.db.query('SELECT count(*)::int AS n FROM zones WHERE child_id=$1', [childId]);
    if (n!.n >= 30) throw new HttpError(409, 'limit', 'Vous avez atteint le nombre maximum de lieux.');
    const [z1] = await ctx.db.query(
      `INSERT INTO zones (child_id, name, kind, lat, lng, radius_m, notify_exit, notify_entry, active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [childId, b.name, b.kind, b.lat, b.lng, b.radiusM, b.notifyExit, b.notifyEntry, b.active],
    );
    await initZone(ctx, z1!.id);
    await notifyMembers(ctx, childId, 'zones');
    res.status(201).json({ zone: (await ctx.db.query(`SELECT ${ZONE_COLUMNS} FROM zones WHERE id=$1`, [z1!.id]))[0] });
  });

  const zoneChild = async (req: Request) => {
    const zoneId = idParam(req, 'zoneId');
    const { childId } = await requireChild(ctx, req, idParam(req), 'primary');
    const [zone] = await ctx.db.query(`SELECT ${ZONE_COLUMNS} FROM zones WHERE id=$1 AND child_id=$2`, [zoneId, childId]);
    if (!zone) throw notFound();
    return { childId, zone };
  };

  r.patch('/:id/zones/:zoneId', async (req, res) => {
    const { childId, zone } = await zoneChild(req);
    const b = { ...zone, ...parse(z.object(zoneFields).partial(), req.body) } as any;
    await ctx.db.query(
      'UPDATE zones SET name=$2, kind=$3, lat=$4, lng=$5, radius_m=$6, notify_exit=$7, notify_entry=$8, active=$9 WHERE id=$1',
      [zone.id, b.name, b.kind, b.lat, b.lng, b.radiusM, b.notifyExit, b.notifyEntry, b.active],
    );
    const moved = b.lat !== zone.lat || b.lng !== zone.lng || b.radiusM !== zone.radiusM || b.active !== zone.active;
    if (moved) await initZone(ctx, zone.id);
    if (!b.active) await closeZoneAlerts(ctx, zone.id);
    await notifyMembers(ctx, childId, 'zones');
    res.json({ zone: (await ctx.db.query(`SELECT ${ZONE_COLUMNS} FROM zones WHERE id=$1`, [zone.id]))[0] });
  });

  r.delete('/:id/zones/:zoneId', async (req, res) => {
    const { childId, zone } = await zoneChild(req);
    await closeZoneAlerts(ctx, zone.id);
    await ctx.db.query('DELETE FROM zones WHERE id=$1', [zone.id]);
    await notifyMembers(ctx, childId, 'zones');
    res.json({ ok: true });
  });

  // ── Historique, rapport, itinéraire ──
  const range = (req: Request) => {
    const q = parse(z.object({ from: z.iso.datetime({ offset: true }), to: z.iso.datetime({ offset: true }) }), req.query);
    const from = new Date(q.from);
    const to = new Date(q.to);
    if (!(from < to) || to.getTime() - from.getTime() > 101 * 86_400_000) throw new HttpError(400, 'invalid', 'Période incorrecte.');
    return { from, to };
  };
  r.get('/:id/positions', async (req, res) => {
    const { childId } = await requireChild(ctx, req, idParam(req));
    const { from, to } = range(req);
    const positions = await ctx.db.query(
      `SELECT lat, lng, accuracy_m AS "accuracyM", recorded_at AS at FROM positions
       WHERE child_id=$1 AND recorded_at >= $2 AND recorded_at < $3 ORDER BY recorded_at DESC LIMIT 2000`,
      [childId, from, to],
    );
    res.json({ positions: positions.reverse() });
  });
  r.get('/:id/report', async (req, res) => {
    const { childId } = await requireChild(ctx, req, idParam(req));
    const { from, to } = range(req);
    res.json({ report: await buildReport(ctx, childId, from, to) });
  });
  r.post('/:id/directions', limiter(60, 15, (req) => `route|${req.auth.userId}`), async (req, res) => {
    const { childId } = await requireChild(ctx, req, idParam(req));
    const b = parse(z.object({
      origin: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
      mode: z.enum(['walk', 'drive']),
    }), req.body);
    const child = await one(req, childId);
    if (!child?.position) throw new HttpError(409, 'no_position', 'Aucune position reçue pour le moment.');
    res.json({ route: await computeRoute(ctx, b.origin, child.position, b.mode), destination: child.position });
  });

  // ── Famille ──
  r.get('/:id/members', async (req, res) => {
    const { childId, role } = await requireChild(ctx, req, idParam(req));
    const members = await ctx.db.query(
      `SELECT u.id AS "userId", u.full_name AS "fullName", u.phone, m.role, m.receives_alerts AS "receivesAlerts", (u.id=$2) AS me
       FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.child_id=$1 ORDER BY m.role, u.full_name`,
      [childId, req.auth.userId],
    );
    const invitations = role === 'primary'
      ? await ctx.db.query(
          `SELECT id, label, status, expires_at AS "expiresAt" FROM invitations
           WHERE child_id=$1 AND status<>'accepted' AND expires_at > $2 ORDER BY created_at DESC`, [childId, ctx.now()])
      : [];
    res.json({ members, invitations });
  });

  r.patch('/:id/members/me', async (req, res) => {
    const { childId } = await requireChild(ctx, req, idParam(req));
    const b = parse(z.object({ receivesAlerts: z.boolean() }), req.body);
    await ctx.db.query('UPDATE memberships SET receives_alerts=$3 WHERE child_id=$1 AND user_id=$2', [childId, req.auth.userId, b.receivesAlerts]);
    res.json({ ok: true });
  });

  r.delete('/:id/members/:userId', async (req, res) => {
    const target = req.params.userId === 'me' ? req.auth.userId : idParam(req, 'userId');
    const self = target === req.auth.userId;
    const { childId, role } = await requireChild(ctx, req, idParam(req), self ? undefined : 'primary');
    if (self && role === 'primary') {
      throw new HttpError(409, 'primary_cannot_leave', 'Confiez d’abord la responsabilité à un autre proche.');
    }
    const gone = await ctx.db.query('DELETE FROM memberships WHERE child_id=$1 AND user_id=$2 RETURNING user_id', [childId, target]);
    if (!gone.length) throw notFound();
    ctx.notifyUsers([target], { childId, reason: 'membership' });
    await notifyMembers(ctx, childId, 'members');
    res.json({ ok: true });
  });

  r.post('/:id/transfer', async (req, res) => {
    const { childId } = await requireChild(ctx, req, idParam(req), 'primary');
    const b = parse(z.object({ userId: z.uuid() }), req.body);
    await ctx.db.tx(async (q) => {
      const [m] = await q.query(`SELECT 1 AS ok FROM memberships WHERE child_id=$1 AND user_id=$2 AND role='secondary' FOR UPDATE`, [childId, b.userId]);
      if (!m) throw notFound();
      await q.query(`UPDATE memberships SET role='secondary' WHERE child_id=$1 AND role='primary'`, [childId]);
      await q.query(`UPDATE memberships SET role='primary' WHERE child_id=$1 AND user_id=$2`, [childId, b.userId]);
    });
    await notifyMembers(ctx, childId, 'members');
    res.json({ ok: true });
  });

  r.post('/:id/invitations', limiter(30, 60, (req) => `invite|${req.auth.userId}`), async (req, res) => {
    const { childId } = await requireChild(ctx, req, idParam(req), 'primary');
    const b = parse(z.object({ label: z.string().trim().min(1, 'Indiquez qui vous invitez.').max(40) }), req.body);
    const code = randomCode(8);
    const now = ctx.now();
    const [inv] = await ctx.db.query(
      `INSERT INTO invitations (child_id, invited_by, label, code_hash, created_at, expires_at) VALUES ($1,$2,$3,$4,$5,$6)
       RETURNING id, label, status, expires_at AS "expiresAt"`,
      [childId, req.auth.userId, b.label, sha256(code), now, new Date(now.getTime() + 7 * 86_400_000)],
    );
    res.status(201).json({ invitation: inv, code });
  });
  r.delete('/:id/invitations/:invitationId', async (req, res) => {
    const { childId } = await requireChild(ctx, req, idParam(req), 'primary');
    const gone = await ctx.db.query('DELETE FROM invitations WHERE id=$1 AND child_id=$2 RETURNING id', [idParam(req, 'invitationId'), childId]);
    if (!gone.length) throw notFound();
    res.json({ ok: true });
  });
  return r;
}

async function closeZoneAlerts(ctx: Context, zoneId: string) {
  await ctx.db.query('UPDATE alerts SET resolved_at=$2 WHERE zone_id=$1 AND resolved_at IS NULL', [zoneId, ctx.now()]);
}

/** A new or moved place starts from the child's recent position, without raising an alert. */
async function initZone(ctx: Context, zoneId: string) {
  const [z1] = await ctx.db.query(
    `SELECT z.lat, z.lng, z.radius_m, z.active, d.last_fix_at, d.last_lat, d.last_lng, d.last_accuracy_m
     FROM zones z LEFT JOIN devices d ON d.child_id=z.child_id WHERE z.id=$1`, [zoneId]);
  let state = unknownState();
  if (z1?.active && z1.last_fix_at && ctx.now().getTime() - z1.last_fix_at.getTime() < 10 * 60_000) {
    state = evaluateZone(
      { lat: z1.lat, lng: z1.lng, radiusM: z1.radius_m }, state,
      { at: z1.last_fix_at, lat: z1.last_lat, lng: z1.last_lng, accuracyM: z1.last_accuracy_m ?? 1e9 }, null,
    ).next;
  }
  await saveZoneState(ctx.db, zoneId, state);
  if (state.state === 'inside') await closeZoneAlerts(ctx, zoneId);
}

export function invitationsRouter(ctx: Context): Router {
  const r = Router();
  r.use(limiter(20, 15, (req) => `code|${req.auth.userId}`));
  const codeBody = z.object({ code: z.string().max(40) });
  const find = async (body: unknown) => {
    const [inv] = await ctx.db.query(
      `SELECT i.id, i.child_id, c.name AS "childName", u.full_name AS "invitedBy" FROM invitations i
       JOIN children c ON c.id=i.child_id JOIN users u ON u.id=i.invited_by
       WHERE i.code_hash=$1 AND i.status='pending' AND i.expires_at > $2`,
      [sha256(normalizeCode(parse(codeBody, body).code)), ctx.now()],
    );
    if (!inv) throw new HttpError(404, 'bad_code', 'Ce code est incorrect ou n’est plus valable. Demandez un nouveau code.');
    return inv;
  };
  r.post('/preview', async (req, res) => {
    const inv = await find(req.body);
    res.json({ childName: inv.childName, invitedBy: inv.invitedBy });
  });
  r.post('/accept', async (req, res) => {
    const inv = await find(req.body);
    await ctx.db.tx(async (q) => {
      const [ok] = await q.query(`UPDATE invitations SET status='accepted' WHERE id=$1 AND status='pending' RETURNING id`, [inv.id]);
      if (!ok) throw new HttpError(409, 'bad_code', 'Ce code a déjà été utilisé.');
      await q.query(`INSERT INTO memberships (child_id, user_id, role) VALUES ($1,$2,'secondary') ON CONFLICT DO NOTHING`, [inv.child_id, req.auth.userId]);
    });
    await notifyMembers(ctx, inv.child_id, 'members');
    res.json({ child: (await listChildren(ctx, req.auth.userId, inv.child_id))[0] });
  });
  r.post('/decline', async (req, res) => {
    const inv = await find(req.body);
    await ctx.db.query(`UPDATE invitations SET status='declined' WHERE id=$1 AND status='pending'`, [inv.id]);
    await notifyMembers(ctx, inv.child_id, 'members');
    res.json({ ok: true });
  });
  return r;
}

export function alertsRouter(ctx: Context): Router {
  const r = Router();
  r.get('/', async (req, res) => {
    const alerts = await ctx.db.query(
      `SELECT a.id, a.child_id AS "childId", c.name AS "childName", c.timezone, a.type, a.zone_name AS "zoneName", a.battery, a.lat, a.lng,
         a.occurred_at AS "occurredAt", a.resolved_at AS "resolvedAt", ru.full_name AS "resolvedBy",
         (SELECT COALESCE(json_agg(json_build_object('userId', k.user_id, 'name', u.full_name, 'at', k.acked_at) ORDER BY k.acked_at), '[]'::json)
            FROM alert_acks k JOIN users u ON u.id=k.user_id WHERE k.alert_id=a.id) AS acks,
         EXISTS (SELECT 1 FROM alert_acks k WHERE k.alert_id=a.id AND k.user_id=$1) AS seen
       FROM alerts a JOIN memberships m ON m.child_id=a.child_id AND m.user_id=$1 JOIN children c ON c.id=a.child_id
       LEFT JOIN users ru ON ru.id=a.resolved_by
       ORDER BY (a.resolved_at IS NULL) DESC, a.occurred_at DESC LIMIT 100`,
      [req.auth.userId],
    );
    res.json({ alerts });
  });
  const load = async (req: Request) => {
    const [a] = await ctx.db.query('SELECT id, child_id FROM alerts WHERE id=$1', [idParam(req)]);
    if (!a) throw notFound();
    await requireChild(ctx, req, a.child_id);
    return a;
  };
  const ack = (alertId: string, userId: string) =>
    ctx.db.query('INSERT INTO alert_acks (alert_id, user_id, acked_at) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [alertId, userId, ctx.now()]);
  r.post('/:id/ack', async (req, res) => {
    const a = await load(req);
    await ack(a.id, req.auth.userId);
    await notifyMembers(ctx, a.child_id, 'alert');
    res.json({ ok: true });
  });
  r.post('/:id/resolve', async (req, res) => {
    const a = await load(req);
    await ack(a.id, req.auth.userId);
    await ctx.db.query('UPDATE alerts SET resolved_at=$2, resolved_by=$3 WHERE id=$1 AND resolved_at IS NULL', [a.id, ctx.now(), req.auth.userId]);
    await notifyMembers(ctx, a.child_id, 'alert');
    res.json({ ok: true });
  });
  return r;
}
