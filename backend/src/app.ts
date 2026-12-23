import path from 'node:path';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { authRouter, limiter, meRouter, requireAuth } from './auth';
import { alertsRouter, childrenRouter, invitationsRouter } from './children';
import { Context } from './context';
import { deviceRouter, gatewayRouter } from './devices';
import { errorHandler, notFound } from './http';

/** Serves the built web app, so one program is enough to run everything. */
function website(dir: string) {
  const r = express.Router();
  r.use(
    helmet({
      // OpenStreetMap refuses tile requests that carry no referrer.
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      crossOriginOpenerPolicy: false,
      originAgentCluster: false,
      strictTransportSecurity: false,
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", 'https://maps.googleapis.com', 'https://maps.gstatic.com'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https://tile.openstreetmap.org', 'https://*.googleapis.com', 'https://*.gstatic.com', 'https://*.google.com'],
          connectSrc: ["'self'", 'ws:', 'wss:', 'https://nominatim.openstreetmap.org', 'https://*.googleapis.com'],
          workerSrc: ["'self'", 'blob:'],
          frameAncestors: ["'none'"],
          objectSrc: ["'none'"],
        },
      },
    }),
    express.static(dir),
  );
  r.get(/^\/(?!api\/|device\/|internal\/)/, (req, res, next) => (req.accepts('html') ? res.sendFile('index.html', { root: dir }) : next()));
  return r;
}

export function createApp(ctx: Context) {
  const app = express();
  app.set('trust proxy', ctx.config.TRUST_PROXY);
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: ctx.config.isProduction ? ctx.config.webOrigins : true }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/health', async (_req, res) => {
    await ctx.db.query('SELECT 1 AS ok');
    res.json({ ok: true });
  });
  app.use('/device/v1', deviceRouter(ctx));
  app.use('/internal', gatewayRouter(ctx));
  app.use('/api/auth', authRouter(ctx));

  const api = express.Router();
  api.use(limiter(3000, 5), requireAuth(ctx), limiter(400, 5, (req) => `session|${req.auth.sessionId}`));
  api.use('/me', meRouter(ctx));
  api.use('/children', childrenRouter(ctx));
  api.use('/invitations', invitationsRouter(ctx));
  api.use('/alerts', alertsRouter(ctx));
  app.use('/api', api);

  if (ctx.config.WEB_DIR) app.use(website(path.resolve(ctx.config.WEB_DIR)));

  app.use(() => {
    throw notFound();
  });
  app.use(errorHandler);
  return app;
}
