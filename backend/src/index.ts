import 'dotenv/config';
import { createServer, RequestListener, Server } from 'node:http';
import nodemailer from 'nodemailer';
import { createApp } from './app';
import { loadConfig } from './config';
import { Context } from './context';
import { migrate, openDb } from './db';
import { createDemoDevices } from './devices';
import { startJobs } from './jobs';
import { expoPush } from './push';
import { attachRealtime } from './realtime';

const starting: RequestListener = (_req, res) => void res.writeHead(503, { 'Retry-After': '2' }).end();

const listen = (http: Server, port: number) =>
  new Promise<void>((resolve, reject) => {
    http.once('error', (e: NodeJS.ErrnoException) => reject(
      e.code === 'EADDRINUSE' ? new Error(`SafeKid est déjà ouvert dans une autre fenêtre (port ${port}). Fermez-la, puis recommencez.`) : e,
    ));
    http.listen(port, resolve);
  });

async function main() {
  const config = loadConfig(process.env);
  // The port is taken first: two programs opening the same local database would corrupt it.
  const http = createServer(starting);
  await listen(http, config.PORT);
  const db = await openDb({ url: config.DATABASE_URL, localDir: config.LOCAL_DB_DIR });
  await migrate(db);
  if (config.NODE_ENV === 'development' && !config.DATABASE_URL) await createDemoDevices({ db });

  const transport = config.SMTP_URL ? nodemailer.createTransport(config.SMTP_URL) : null;
  const ctx: Context = {
    config,
    db,
    fetch,
    now: () => new Date(),
    push: expoPush(fetch, config.EXPO_ACCESS_TOKEN),
    sendMail: transport
      ? async (to, subject, text) => void (await transport.sendMail({ from: config.MAIL_FROM, to, subject, text }))
      : config.isProduction
        ? null
        : async (to, _subject, text) => console.log(`[email de test pour ${to}]\n${text}`),
    notifyUsers: () => undefined,
    disconnectSession: () => undefined,
  };
  http.off('request', starting);
  http.on('request', createApp(ctx));
  const io = attachRealtime(http, ctx);
  const stopJobs = startJobs(ctx);
  console.log(`SafeKid écoute sur http://localhost:${config.PORT}`);
  console.log(config.DATABASE_URL ? 'Base : PostgreSQL' : `Base locale : ${config.LOCAL_DB_DIR}`);
  if (!config.GOOGLE_MAPS_API_KEY) console.log('GOOGLE_MAPS_API_KEY absente : pas d’itinéraire dans l’application.');

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    stopJobs();
    await io.close();
    await db.close();
    process.exit(0);
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
