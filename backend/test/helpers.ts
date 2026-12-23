import request from 'supertest';
import { createApp } from '../src/app';
import { loadConfig } from '../src/config';
import { Context, PushMessage, PushResult } from '../src/context';
import { migrate, openDb } from '../src/db';
import { createDevice } from '../src/devices';

export const GATEWAY = 'gateway-secret-for-tests-only';
export const HOME = { lat: 3.848, lng: 11.502 };
export const north = (m: number) => ({ lat: HOME.lat + m / 111195, lng: HOME.lng });

export async function setup() {
  const db = await openDb({ url: process.env.TEST_DATABASE_URL });
  if (process.env.TEST_DATABASE_URL) await db.query('DROP SCHEMA public CASCADE').then(() => db.query('CREATE SCHEMA public'));
  await migrate(db);
  const state = {
    now: new Date('2026-12-21T08:00:00Z'),
    pushed: [] as PushMessage[],
    pushReply: (m: PushMessage): PushResult => ({ ok: true, id: `ticket-${m.to}` }),
    mails: [] as { to: string; text: string }[],
    events: [] as { userIds: string[]; reason: string }[],
    fetches: [] as { url: string; init: any }[],
    fetchReply: () => Response.json({ routes: [] }),
  };
  const ctx: Context = {
    config: loadConfig({ NODE_ENV: 'test', GATEWAY_SECRET: GATEWAY, GOOGLE_MAPS_API_KEY: 'k', TRUST_PROXY: '1' }),
    db,
    now: () => state.now,
    push: { send: async (m) => (state.pushed.push(...m), m.map(state.pushReply)), receipts: async () => ({}) },
    sendMail: async (to, _s, text) => void state.mails.push({ to, text }),
    notifyUsers: (userIds, e) => void state.events.push({ userIds, reason: e.reason }),
    disconnectSession: () => undefined,
    fetch: (async (url: string, init: any) => (state.fetches.push({ url, init }), state.fetchReply())) as any,
  };
  const app = createApp(ctx);
  let n = 0;

  const as = (token?: string, ip = '10.0.0.1') =>
    async (method: 'get' | 'post' | 'patch' | 'put' | 'delete', path: string, body?: unknown) => {
      let r = request(app)[method](path).set('X-Forwarded-For', ip);
      if (token) r = r.set('Authorization', `Bearer ${token}`);
      return body === undefined ? r : r.send(body as object);
    };
  const user = async (name: string, extra: object = {}) => {
    n++;
    const res = await as(undefined, `10.1.${n >> 8}.${n & 255}`)('post', '/api/auth/register', {
      fullName: name, phone: `+2376900${String(n).padStart(5, '0')}`, email: `u${n}@example.cm`, password: 'motdepasse', country: 'CM', ...extra,
    });
    if (res.status !== 201) throw new Error(JSON.stringify(res.body));
    return { ...res.body.user, token: res.body.token as string, call: as(res.body.token, `10.2.0.${n & 255}`) };
  };
  type User = Awaited<ReturnType<typeof user>>;
  const child = async (parent: User, name = 'Emma') =>
    (await parent.call('post', '/api/children', { name, guardianConfirmed: true })).body.child.id as string;
  const chip = async (parent: User, childId: string) => {
    const d = await createDevice(ctx, { serial: `IMEI${++n}` });
    const claim = await parent.call('post', `/api/children/${childId}/device`, { code: d.claimCode });
    if (claim.status !== 200) throw new Error(JSON.stringify(claim.body));
    const send = (body: object) =>
      request(app).post('/device/v1/positions').set('Authorization', `Device ${d.serial}:${d.secret}`).send(body);
    const at = (metres: number, extra: object = {}) => send({ points: [{ ageS: 0, acc: 12, ...north(metres), ...extra }] });
    return { ...d, send, at };
  };
  const join = async (parent: User, childId: string, other: User) => {
    const { code } = (await parent.call('post', `/api/children/${childId}/invitations`, { label: 'Papa' })).body;
    const r = await other.call('post', '/api/invitations/accept', { code });
    if (r.status !== 200) throw new Error(JSON.stringify(r.body));
  };
  const home = async (parent: User, childId: string, extra: object = {}) =>
    (await parent.call('post', `/api/children/${childId}/zones`, { name: 'Maison', kind: 'home', ...HOME, radiusM: 150, ...extra })).body.zone;
  const alerts = async (u: User) => (await u.call('get', '/api/alerts')).body.alerts as any[];
  const wait = (seconds: number) => void (state.now = new Date(state.now.getTime() + seconds * 1000));
  const push = async (u: User) => {
    const token = `ExponentPushToken[${++n}abc]`;
    const r = await u.call('put', '/api/me/push-token', { token });
    if (r.status !== 200) throw new Error(JSON.stringify(r.body));
    return token;
  };
  return { ctx, app, state, as, user, child, chip, join, home, alerts, wait, push };
}
export type World = Awaited<ReturnType<typeof setup>>;
