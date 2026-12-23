import 'dotenv/config';
import { openDb } from '../src/db';
import { createDevice } from '../src/devices';

async function main() {
  const [serial, interval] = process.argv.slice(2);
  if (!serial || !process.env.DATABASE_URL) {
    throw new Error('Usage : DATABASE_URL=… npm run device:create -- <IMEI ou numéro de série> [intervalle en secondes]');
  }
  const db = await openDb({ url: process.env.DATABASE_URL });
  const d = await createDevice({ db }, { serial, intervalSec: interval ? Number(interval) : undefined });
  console.log(`Numéro de série : ${d.serial}\nCode à imprimer sur la boîte : ${d.claimCode}\nSecret de la puce : ${d.secret}`);
  await db.close();
}
main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
