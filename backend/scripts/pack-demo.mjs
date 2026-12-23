// Builds a ready-to-run Windows folder: nothing to install except Node.js.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const backend = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(process.argv[2] ?? path.join(backend, 'dist-demo'), 'SafeKid');
const program = path.join(out, 'programme');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(program, { recursive: true });

execSync('npx expo export --platform web --output-dir ' + JSON.stringify(path.join(program, 'web')), {
  cwd: path.join(backend, '../app'), stdio: 'inherit', env: { ...process.env, EXPO_PUBLIC_API_URL: '' },
});
await build({
  absWorkingDir: backend, entryPoints: { serveur: 'src/index.ts', puce: 'scripts/simulate.ts', qr: 'node_modules/qrcode-terminal/lib/main.js' }, outdir: path.join(program, 'code'),
  bundle: true, platform: 'node', target: 'node20', format: 'cjs', external: ['@electric-sql/pglite', 'pg-native'],
});
fs.cpSync(path.join(backend, 'migrations'), path.join(program, 'migrations'), { recursive: true });
fs.cpSync(path.join(backend, 'node_modules/@electric-sql/pglite'), path.join(program, 'node_modules/@electric-sql/pglite'), {
  recursive: true, filter: (f) => !/\.(map|d\.c?ts)$/.test(f),
});

fs.writeFileSync(path.join(program, 'lancer.js'), `const { spawn } = require('node:child_process');
const path = require('node:path');
const os = require('node:os');
const dgram = require('node:dgram');
if (Number(process.versions.node.split('.')[0]) < 20) {
  console.log('Votre version de Node.js est trop ancienne (' + process.version + '). Installez la derniere version sur https://nodejs.org');
  process.exit(1);
}
process.env.WEB_DIR = path.join(__dirname, 'web');
process.env.LOCAL_DB_DIR = path.join(__dirname, '..', 'donnees', 'base');
process.env.PORT = process.env.PORT || '3000';
const url = 'http://localhost:' + process.env.PORT;
console.log('Demarrage de SafeKid, patientez quelques secondes...');
require('./code/serveur.js');
// Asks the system which network card reaches the outside; nothing is sent.
const mainAddress = () => new Promise((resolve) => {
  const s = dgram.createSocket('udp4');
  const done = (v) => { try { s.close(); } catch {} resolve(v); };
  s.on('error', () => done(null));
  s.connect(53, '8.8.8.8', () => done(s.address().address));
});
const phone = async () => {
  const all = Object.values(os.networkInterfaces()).flat().filter((i) => i.family === 'IPv4' && !i.internal).map((i) => i.address);
  const main = await mainAddress();
  const best = all.includes(main) ? main : all[0];
  if (!best) return console.log('\\nTelephone : connectez d\\'abord cet ordinateur au Wi-Fi.');
  const link = (ip) => 'http://' + ip + ':' + process.env.PORT;
  console.log('\\nSUR VOTRE TELEPHONE (meme Wi-Fi), scannez ce code ou tapez : ' + link(best) + '\\n');
  require('./code/qr.js').generate(link(best), { small: true });
  const others = all.filter((ip) => ip !== best);
  if (others.length) console.log('Si cela ne marche pas, essayez : ' + others.map(link).join('  ou  '));
};
const wait = setInterval(async () => {
  const ok = await fetch(url + '/health').then((r) => r.ok, () => false);
  if (!ok) return;
  clearInterval(wait);
  console.log('SafeKid est pret : ' + url + '\\nGardez cette fenetre ouverte.');
  void phone();
  if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore' });
}, 500);
`);
const bat = (name, title, command) => fs.writeFileSync(path.join(out, name), [
  '@echo off', 'chcp 65001 >nul', `title ${title}`, 'cd /d "%~dp0"',
  'if not exist "programme\\lancer.js" goto zip', 'where node >nul 2>nul', 'if errorlevel 1 goto node',
  command, 'echo.', 'pause', 'exit /b',
  ':zip', 'echo Decompressez d\'abord le fichier ZIP : clic droit dessus, puis Extraire tout.', 'pause', 'exit /b',
  ':node', 'echo Node.js n\'est pas installe. Installez-le depuis https://nodejs.org puis recommencez.', 'pause', 'exit /b', '',
].join('\r\n'));
bat('1 - Demarrer SafeKid.bat', 'SafeKid', 'node "programme\\lancer.js"');
bat('2 - Puce de demonstration.bat', 'Puce de demonstration', 'node "programme\\code\\puce.js" --menu --vitesse 8');
fs.writeFileSync(path.join(out, 'LISEZ-MOI.txt'), `﻿SafeKid - essai sur ordinateur

1. Double-cliquez sur "1 - Demarrer SafeKid". Le navigateur s'ouvre sur http://localhost:3000
2. Creez votre compte, ajoutez un enfant, puis entrez le code de puce DEMO1.
3. Double-cliquez sur "2 - Puce de demonstration".
4. Dans l'application, touchez "Continuer", puis "(prenom) est dans ce lieu", puis "Enregistrer".
5. Dans la fenetre de la puce, tapez 1 puis Entree : l'enfant s'eloigne. L'alerte arrive en moins d'une minute.
   Tapez 4 puis Entree pour tester le SOS.

Gardez les deux fenetres noires ouvertes pendant l'essai.
Sur telephone : connectez-le au meme Wi-Fi, puis scannez le code affiche dans la fenetre SafeKid.
Si Windows demande l'autorisation pour Node.js, acceptez pour les reseaux prives.

Pour tout recommencer a zero : fermez les fenetres et supprimez le dossier "donnees".
`.replace(/\n/g, '\r\n'));
console.log('Prêt :', out);
