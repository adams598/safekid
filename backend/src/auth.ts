import { Request, RequestHandler, Router } from 'express';
import { isPossiblePhoneNumber } from 'libphonenumber-js';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { Context } from './context';
import { checkPassword, hashPassword, normalizeCode, randomCode, randomToken, sha256 } from './crypto';
import { Queryable } from './db';
import { releaseDevices } from './devices';
import { HttpError, idParam, notFound, parse } from './http';

const SESSION_DAYS = 180;
const DAY = 86_400_000;

export interface Auth { userId: string; sessionId: string; expiresAt: Date }
declare global {
  namespace Express {
    interface Request { auth: Auth }
  }
}

export async function findSession(ctx: Context, token: string): Promise<Auth | null> {
  const now = ctx.now();
  const [s] = await ctx.db.query('SELECT id, user_id, last_used_at, expires_at FROM sessions WHERE token_hash=$1 AND expires_at > $2', [
    sha256(token), now,
  ]);
  if (!s) return null;
  if (now.getTime() - s.last_used_at.getTime() > 3_600_000) {
    s.expires_at = new Date(now.getTime() + SESSION_DAYS * DAY);
    await ctx.db.query('UPDATE sessions SET last_used_at=$2, expires_at=$3 WHERE id=$1', [s.id, now, s.expires_at]);
  }
  return { userId: s.user_id, sessionId: s.id, expiresAt: s.expires_at };
}

export const requireAuth = (ctx: Context): RequestHandler => async (req, _res, next) => {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
  const auth = token ? await findSession(ctx, token) : null;
  if (!auth) throw new HttpError(401, 'signed_out', 'Vous devez vous reconnecter.');
  req.auth = auth;
  next();
};

export const limiter = (limit: number, minutes: number, key?: (req: Request) => string) =>
  rateLimit({
    windowMs: minutes * 60_000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => key?.(req) ?? ipKeyGenerator(req.ip ?? ''),
    message: { error: 'too_many', message: 'Trop d’essais. Attendez quelques minutes puis réessayez.' },
  });

export const normalizePhone = (s: string) => s.replace(/[\s().-]/g, '').replace(/^00/, '+');
const phone = z.string().max(30).transform(normalizePhone)
  .refine((s) => s.startsWith('+') && isPossiblePhoneNumber(s), 'Ce numéro de téléphone semble incorrect.');
const email = z.string().trim().toLowerCase().max(200).pipe(z.email('Cette adresse email semble incorrecte.'));
const password = z.string('Choisissez un mot de passe.').min(8, 'Le mot de passe doit avoir au moins 8 caractères.').max(200, 'Mot de passe trop long.');
const name = z.string().trim().min(1, 'Indiquez votre nom.').max(80, 'Ce nom est trop long.');
const country = z.string().regex(/^[A-Z]{2}$/);
const deviceLabel = z.string().trim().max(60).default('Appareil');

const USER_COLUMNS = 'id, full_name AS "fullName", phone, email, country';

async function createSession(ctx: Context, q: Queryable, userId: string, label: string): Promise<string> {
  const token = randomToken();
  const now = ctx.now();
  await q.query(
    'INSERT INTO sessions (user_id, token_hash, label, created_at, last_used_at, expires_at) VALUES ($1,$2,$3,$4,$4,$5)',
    [userId, sha256(token), label, now, new Date(now.getTime() + SESSION_DAYS * DAY)],
  );
  return token;
}

async function endSessions(ctx: Context, userId: string, where: { only?: string; except?: string }) {
  const rows = await ctx.db.query(
    `DELETE FROM sessions WHERE user_id=$1 AND ($2::uuid IS NULL OR id=$2) AND ($3::uuid IS NULL OR id<>$3) RETURNING id`,
    [userId, where.only ?? null, where.except ?? null],
  );
  rows.forEach((r) => ctx.disconnectSession(r.id));
  return rows.length;
}

function translateDuplicate(e: any): never {
  if (e?.code === '23505') {
    const field = String(e.constraint).includes('email') ? 'Cette adresse email' : 'Ce numéro de téléphone';
    throw new HttpError(409, 'already_used', `${field} a déjà un compte.`);
  }
  throw e;
}

export function authRouter(ctx: Context): Router {
  const r = Router();
  const login = (req: Request) => String(req.body?.login ?? '').trim().toLowerCase().slice(0, 200);

  r.post('/register', limiter(20, 60), async (req, res) => {
    const b = parse(z.object({ fullName: name, phone, email: email.optional(), password, country, deviceLabel }), req.body);
    const hash = await hashPassword(b.password);
    const out = await ctx.db.tx(async (q) => {
      const [user] = await q.query(
        `INSERT INTO users (full_name, phone, email, country, password_hash) VALUES ($1,$2,$3,$4,$5) RETURNING ${USER_COLUMNS}`,
        [b.fullName, b.phone, b.email ?? null, b.country, hash],
      );
      return { token: await createSession(ctx, q, user!.id, b.deviceLabel), user };
    }).catch(translateDuplicate);
    res.status(201).json(out);
  });

  r.post(
    '/login',
    limiter(200, 15),
    limiter(10, 15, (req) => `${ipKeyGenerator(req.ip ?? '')}|${login(req)}`),
    limiter(50, 15, (req) => `login|${login(req)}`),
    async (req, res) => {
      const b = parse(z.object({ login: z.string().trim().min(1).max(200), password: z.string().min(1).max(200), deviceLabel }), req.body);
      const id = b.login.includes('@') ? b.login.toLowerCase() : normalizePhone(b.login);
      const [user] = await ctx.db.query(`SELECT ${USER_COLUMNS}, password_hash FROM users WHERE email=$1 OR phone=$1`, [id]);
      if (!(await checkPassword(b.password, user?.password_hash))) {
        throw new HttpError(401, 'bad_login', 'Numéro ou mot de passe incorrect.');
      }
      const { password_hash: _, ...safe } = user!;
      res.json({ token: await createSession(ctx, ctx.db, user!.id, b.deviceLabel), user: safe });
    },
  );

  r.post('/forgot', limiter(10, 60), async (req, res) => {
    const b = parse(z.object({ email }), req.body);
    if (!ctx.sendMail) {
      throw new HttpError(503, 'unavailable', 'L’envoi d’emails n’est pas encore disponible. Contactez l’assistance SafeKid.');
    }
    const [user] = await ctx.db.query('SELECT id FROM users WHERE email=$1', [b.email]);
    if (user) {
      const code = randomCode(10);
      await ctx.db.tx(async (q) => {
        await q.query('DELETE FROM password_resets WHERE user_id=$1', [user.id]);
        await q.query('INSERT INTO password_resets (code_hash, user_id, expires_at) VALUES ($1,$2,$3)', [
          sha256(code), user.id, new Date(ctx.now().getTime() + 30 * 60_000),
        ]);
      });
      void ctx
        .sendMail(b.email, 'Votre code SafeKid',
          `Bonjour,\n\nVotre code pour changer de mot de passe : ${code}\n\nIl est valable 30 minutes. Si vous n’avez rien demandé, ignorez ce message.\n`)
        .catch((e) => console.error('Email non envoyé :', e.message));
    }
    res.json({ ok: true });
  });

  r.post('/reset', limiter(20, 60), async (req, res) => {
    const b = parse(z.object({ code: z.string().max(40), password }), req.body);
    const [reset] = await ctx.db.query('DELETE FROM password_resets WHERE code_hash=$1 AND expires_at > $2 RETURNING user_id', [
      sha256(normalizeCode(b.code)), ctx.now(),
    ]);
    if (!reset) throw new HttpError(400, 'bad_code', 'Ce code est incorrect ou n’est plus valable.');
    await ctx.db.query('UPDATE users SET password_hash=$2 WHERE id=$1', [reset.user_id, await hashPassword(b.password)]);
    await endSessions(ctx, reset.user_id, {});
    res.json({ ok: true });
  });
  return r;
}

export function meRouter(ctx: Context): Router {
  const r = Router();
  r.get('/', async (req, res) => {
    const [user] = await ctx.db.query(`SELECT ${USER_COLUMNS} FROM users WHERE id=$1`, [req.auth.userId]);
    res.json({ user });
  });

  r.patch('/', async (req, res) => {
    const b = parse(z.object({ fullName: name.optional(), phone: phone.optional(), email: email.nullable().optional() }), req.body);
    const [user] = await ctx.db
      .query(
        `UPDATE users SET full_name=COALESCE($2, full_name), phone=COALESCE($3, phone),
         email=CASE WHEN $4::bool THEN $5 ELSE email END WHERE id=$1 RETURNING ${USER_COLUMNS}`,
        [req.auth.userId, b.fullName ?? null, b.phone ?? null, b.email !== undefined, b.email ?? null],
      )
      .catch(translateDuplicate);
    res.json({ user });
  });

  const confirm = async (userId: string, given: string) => {
    const [u] = await ctx.db.query('SELECT password_hash FROM users WHERE id=$1', [userId]);
    if (!(await checkPassword(given, u?.password_hash))) throw new HttpError(403, 'bad_password', 'Votre mot de passe actuel est incorrect.');
  };
  const perUser = limiter(10, 15, (req) => `me|${req.auth.userId}`);

  r.post('/password', perUser, async (req, res) => {
    const b = parse(z.object({ current: z.string().max(200), password }), req.body);
    await confirm(req.auth.userId, b.current);
    await ctx.db.query('UPDATE users SET password_hash=$2 WHERE id=$1', [req.auth.userId, await hashPassword(b.password)]);
    await endSessions(ctx, req.auth.userId, { except: req.auth.sessionId });
    res.json({ ok: true });
  });

  r.post('/delete', perUser, async (req, res) => {
    const b = parse(z.object({ password: z.string().max(200) }), req.body);
    const { userId } = req.auth;
    await confirm(userId, b.password);
    const others = await ctx.db.tx(async (q) => {
      const affected = await q.query(
        `SELECT DISTINCT o.user_id FROM memberships m JOIN memberships o ON o.child_id=m.child_id AND o.user_id<>m.user_id
         WHERE m.user_id=$1`, [userId]);
      const owned = await q.query(`SELECT child_id FROM memberships WHERE user_id=$1 AND role='primary'`, [userId]);
      const ids = owned.map((o) => o.child_id);
      await releaseDevices(q, ids);
      await q.query('DELETE FROM children WHERE id = ANY($1::uuid[])', [ids]);
      return affected.map((a) => a.user_id);
    });
    await endSessions(ctx, userId, {});
    await ctx.db.query('DELETE FROM users WHERE id=$1', [userId]);
    ctx.notifyUsers(others, { childId: '', reason: 'membership' });
    res.json({ ok: true });
  });

  r.get('/sessions', async (req, res) => {
    const rows = await ctx.db.query(
      'SELECT id, label, last_used_at AS "lastUsedAt" FROM sessions WHERE user_id=$1 AND expires_at > $2 ORDER BY last_used_at DESC',
      [req.auth.userId, ctx.now()],
    );
    res.json({ sessions: rows.map((s) => ({ ...s, current: s.id === req.auth.sessionId })) });
  });
  r.delete('/sessions/:id', async (req, res) => {
    if (!(await endSessions(ctx, req.auth.userId, { only: idParam(req) }))) throw notFound();
    res.json({ ok: true });
  });
  r.post('/logout', async (req, res) => {
    await endSessions(ctx, req.auth.userId, { only: req.auth.sessionId });
    res.json({ ok: true });
  });

  r.put('/push-token', async (req, res) => {
    const b = parse(z.object({ token: z.string().regex(/^Expo(nent)?PushToken\[[\w-]+\]$/) }), req.body);
    await ctx.db.tx(async (q) => {
      await q.query('DELETE FROM push_tokens WHERE (token=$1 AND session_id<>$2) OR (session_id=$2 AND token<>$1)', [b.token, req.auth.sessionId]);
      await q.query('INSERT INTO push_tokens (session_id, user_id, token) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [
        req.auth.sessionId, req.auth.userId, b.token,
      ]);
    });
    res.json({ ok: true });
  });
  return r;
}
