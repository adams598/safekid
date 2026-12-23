import { Router } from 'express';
import { ipKeyGenerator } from 'express-rate-limit';
import { z } from 'zod';
import { limiter } from './auth';
import { Context } from './context';
import { Queryable } from './db';
import { normalizeCode, randomCode, randomToken, safeEqual, sha256 } from './crypto';
import { HttpError, parse } from './http';
import { ingest } from './ingest';

/** Detaches chips and forgets their last position, so the next family cannot see it. */
export const releaseDevices = (q: Queryable, childIds: string[]) =>
  q.query(
    `UPDATE devices SET child_id=NULL, claimed_at=NULL, last_seen_at=NULL, offline_since=NULL, battery=NULL,
     battery_alert_level=NULL, last_fix_at=NULL, last_lat=NULL, last_lng=NULL, last_accuracy_m=NULL WHERE child_id = ANY($1::uuid[])`,
    [childIds],
  );

const unauthorized = () => new HttpError(401, 'bad_device', 'Puce non reconnue.');

export async function createDevice(ctx: Pick<Context, 'db'>, opts: { serial: string; intervalSec?: number; claimCode?: string; secret?: string }) {
  const secret = opts.secret ?? randomToken();
  const claimCode = opts.claimCode ?? randomCode(10);
  await ctx.db.query('INSERT INTO devices (serial, secret_hash, claim_code_hash, report_interval_s) VALUES ($1,$2,$3,$4)', [
    opts.serial, sha256(secret), sha256(normalizeCode(claimCode)), opts.intervalSec ?? 60,
  ]);
  return { serial: opts.serial, secret, claimCode };
}

/** Local development only: two simulated chips with public codes. */
export async function createDemoDevices(ctx: Pick<Context, 'db'>) {
  for (const n of [1, 2]) {
    const serial = `DEMO${n}`;
    const [known] = await ctx.db.query('SELECT id FROM devices WHERE serial=$1', [serial]);
    if (!known) await createDevice(ctx, { serial, claimCode: serial, secret: `demo-secret-${n}`, intervalSec: 10 });
  }
}

/** Chips that can speak HTTP directly (and the simulator). */
export function deviceRouter(ctx: Context): Router {
  const r = Router();
  r.use(limiter(240, 1, (req) => `device|${ipKeyGenerator(req.ip ?? '')}|${(req.headers.authorization ?? '').split(':')[0]}`));
  r.post('/positions', async (req, res) => {
    const [, serial, secret] = /^Device ([^:]+):(.+)$/.exec(req.headers.authorization ?? '') ?? [];
    if (!serial || !secret) throw unauthorized();
    const [d] = await ctx.db.query('SELECT id, secret_hash FROM devices WHERE serial=$1', [serial]);
    if (!d || !safeEqual(sha256(secret), d.secret_hash)) throw unauthorized();
    const b = parse(z.object({
      points: z.array(z.unknown()).max(200).default([]),
      battery: z.number().min(0).max(100).nullish(),
      sos: z.object({ ageS: z.number().min(0).default(0) }).nullish(),
    }), req.body);
    const now = ctx.now();
    const result = await ingest(ctx, d.id, {
      points: b.points, battery: b.battery, sos: b.sos ? { at: new Date(now.getTime() - b.sos.ageS * 1000) } : null,
    });
    res.json({ ...result, serverTime: now });
  });
  return r;
}

const KNOT = 0.514444;
const traccarBody = z.object({
  device: z.object({ uniqueId: z.string().max(100) }),
  position: z.object({
    fixTime: z.iso.datetime({ offset: true }),
    latitude: z.number(),
    longitude: z.number(),
    valid: z.boolean().default(false),
    outdated: z.boolean().default(false),
    accuracy: z.number().default(0),
    speed: z.number().default(0),
    attributes: z.record(z.string(), z.unknown()).default({}),
  }),
});

/** Commercial trackers: a Traccar gateway decodes their protocol and forwards JSON here. */
export function gatewayRouter(ctx: Context): Router {
  const r = Router();
  r.post('/traccar', async (req, res) => {
    const expected = ctx.config.GATEWAY_SECRET;
    if (!expected || !safeEqual(String(req.headers['x-gateway-secret'] ?? ''), expected)) throw unauthorized();
    const { device, position: p } = parse(traccarBody, req.body);
    const [d] = await ctx.db.query('SELECT id FROM devices WHERE serial=$1', [device.uniqueId]);
    if (!d) {
      res.json({ ignored: 'unknown_device' });
      return;
    }
    const battery = typeof p.attributes.batteryLevel === 'number' ? p.attributes.batteryLevel : null;
    const alarms = String(p.attributes.alarm ?? '').split(',');
    res.json(await ingest(ctx, d.id, {
      points: p.outdated ? [] : [{
        t: p.fixTime, lat: p.latitude, lng: p.longitude, acc: p.accuracy > 0 ? p.accuracy : null,
        method: p.valid ? 'gnss' : 'unknown', speed: p.speed * KNOT, battery,
      }],
      battery,
      sos: alarms.includes('sos') ? { at: new Date(p.fixTime) } : null,
    }));
  });
  return r;
}
