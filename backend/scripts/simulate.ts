import { parseArgs } from 'node:util';

const SCENARIOS = {
  maison: 'reste sur place',
  sortie: 'reste 20 secondes, puis s’éloigne en marchant',
  retour: 'part de loin et revient',
  sos: 'reste sur place et appuie sur SOS',
  batterie: 'reste sur place, la batterie se vide',
};
const { values: a } = parseArgs({
  options: {
    puce: { type: 'string', default: '1' },
    scenario: { type: 'string', default: 'maison' },
    lat: { type: 'string', default: '3.8480' },
    lng: { type: 'string', default: '11.5021' },
    vitesse: { type: 'string', default: '6' },
    serveur: { type: 'string', default: 'http://localhost:3000' },
  },
});
if (!(a.scenario in SCENARIOS)) {
  console.error('Scénarios :\n' + Object.entries(SCENARIOS).map(([k, v]) => `  ${k} : ${v}`).join('\n'));
  process.exit(1);
}
const EVERY = 5;
const start = { lat: Number(a.lat), lng: Number(a.lng) };
const speed = Number(a.vitesse);
let tick = 0;

function metresFromStart(): number {
  const s = tick * EVERY;
  if (a.scenario === 'sortie') return Math.max(0, s - 20) * speed;
  if (a.scenario === 'retour') return Math.max(0, 900 - s * speed);
  return 0;
}

async function step() {
  const m = metresFromStart();
  const noise = () => ((Math.random() - 0.5) * 8) / 111195;
  const battery = a.scenario === 'batterie' ? Math.max(1, 24 - tick * 2) : 82;
  const point = { ageS: 0, acc: 12, method: 'gnss', lat: start.lat + (m * 0.8) / 111195 + noise(), lng: start.lng + (m * 0.6) / 111195 + noise(), battery };
  const sos = a.scenario === 'sos' && tick === 2 ? { ageS: 0 } : null;
  tick++;
  try {
    const res = await fetch(`${a.serveur}/device/v1/positions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Device DEMO${a.puce}:demo-secret-${a.puce}` },
      body: JSON.stringify({ points: [point], sos }),
    });
    const body = (await res.json()) as any;
    if (!res.ok) console.log(`Refusé : ${body.message}`);
    else if (!body.claimed) console.log(`Puce pas encore ajoutée. Dans l’application, entrez le code DEMO${a.puce}.`);
    else console.log(`${new Date().toLocaleTimeString('fr-FR')}  à ${Math.round(m)} m du départ${sos ? '  SOS !' : ''}`);
  } catch {
    console.log('Le serveur ne répond pas.');
  }
}
console.log(`Puce ${a.puce} : ${SCENARIOS[a.scenario as keyof typeof SCENARIOS]} (Ctrl+C pour arrêter)`);
void step();
setInterval(step, EVERY * 1000);
