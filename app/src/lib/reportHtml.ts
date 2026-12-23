import { Report } from '../api/types';
import { clock, distanceText } from './status';

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
export const reportDay = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
export const silence = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`);

export function reportHtml(r: Report, title: string): string {
  const range = `du ${new Date(r.from).toLocaleDateString('fr-FR')} au ${new Date(r.to).toLocaleDateString('fr-FR')}`;
  const rows = r.days.map((d) => `<tr><td>${esc(reportDay(d.date))}</td><td>${d.events
    .map((e) => `${clock(e.at)} : ${e.type === 'zone_exit' ? 'départ de' : 'arrivée à'} ${esc(e.zoneName)}`).join('<br>') || '–'}</td><td>${distanceText(d.distanceM)}</td><td>${d.alerts}</td><td>${d.silentMinutes ? silence(d.silentMinutes) : '–'}</td></tr>`).join('');
  return `<!doctype html><html lang="fr"><meta charset="utf-8"><title>SafeKid - ${esc(r.childName)}</title><style>
body{font:12pt -apple-system,system-ui,sans-serif;color:#1b1f27;margin:24px}h1{font-size:22pt;margin:0}p{color:#4f5866}
table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #dde1e7;text-align:left;padding:8px;vertical-align:top}tr{break-inside:avoid}</style>
<h1>${esc(r.childName)}</h1><p>${esc(title)}, ${range}</p>
<p>${r.totals.daysWithData} jours avec des positions, environ ${distanceText(r.totals.distanceM)} parcourus, ${r.totals.alerts} alertes.</p>
<table><tr><th>Jour</th><th>Lieux</th><th>Distance</th><th>Alertes</th><th>Sans signal</th></tr>${rows}</table>
<p>Distances et heures approximatives, calculées à partir des positions reçues de la puce.</p></html>`;
}
