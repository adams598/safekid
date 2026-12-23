import { Alert, Child, ZoneKind } from '../api/types';

export type Tone = 'ok' | 'warn' | 'danger' | 'unknown' | 'accent';
export type Freshness = 'recent' | 'old' | 'lost' | 'waiting' | 'no_device';
const MIN = 60_000;

export function freshness(child: Child, now: number): Freshness {
  if (!child.device) return 'no_device';
  if (!child.position) return 'waiting';
  const age = now - new Date(child.position.at).getTime();
  if (child.device.offlineSince || age > 30 * MIN) return 'lost';
  return age <= Math.max(3 * MIN, child.device.intervalSec * 2000) ? 'recent' : 'old';
}

export function ago(iso: string, now: number): string {
  const min = Math.floor(Math.max(0, now - new Date(iso).getTime()) / MIN);
  if (min < 1) return 'à l’instant';
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `il y a ${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'hier' : `il y a ${d} jours`;
}
export const lasting = (iso: string, now: number) => ago(iso, now).replace(/^il y a /, '').replace('à l’instant', 'un instant');

export function clock(iso: string): string {
  const d = new Date(iso);
  return `${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}`;
}
export function dayLabel(iso: string, now: number): string {
  const d = new Date(iso);
  const midnight = (t: Date) => new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime();
  const days = Math.round((midnight(new Date(now)) - midnight(d)) / 86_400_000);
  if (days === 0) return 'Aujourd’hui';
  if (days === 1) return 'Hier';
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}

const PLACE: Partial<Record<ZoneKind, string>> = { home: 'À la maison', school: 'À l’école' };
const placeText = (z: Child['insideZones'][number]) => PLACE[z.kind] ?? z.name;
export const de = (name: string) => (/^[aeiouyhàâäéèêëîïôöùûü]/i.test(name) ? `d’${name}` : `de ${name}`);

export interface ChildStatus { tone: Tone; icon: string; title: string; detail: string }

/** The only place that turns data into words about a child. Never says "safe": only where and when. */
export function describe(child: Child, openAlerts: Alert[], now: number): ChildStatus {
  const f = freshness(child, now);
  const seen = child.position ? `Position reçue ${ago(child.position.at, now)}` : '';
  const mine = openAlerts.filter((a) => a.childId === child.id);
  if (mine.some((a) => a.type === 'sos')) return { tone: 'danger', icon: 'alert-circle', title: 'Demande de l’aide (SOS)', detail: seen };
  const exit = mine.find((a) => a.type === 'zone_exit');
  if (exit) return { tone: 'danger', icon: 'alert-circle', title: `A quitté « ${exit.zoneName} »`, detail: seen };
  switch (f) {
    case 'no_device':
      return { tone: 'unknown', icon: 'radio-outline', title: 'Pas encore de puce', detail: 'Ajoutez la puce pour voir sa position.' };
    case 'waiting':
      return { tone: 'unknown', icon: 'hourglass-outline', title: 'En attente de la puce', detail: 'Allumez-la et placez-la près d’une fenêtre.' };
    case 'lost': {
      const since = child.device?.offlineSince ?? child.position!.at;
      return { tone: 'warn', icon: 'help-circle', title: `Pas de nouvelles depuis ${lasting(since, now)}`, detail: 'La carte montre sa dernière position connue.' };
    }
    case 'old':
      return { tone: 'warn', icon: 'time', title: `Position d’${ago(child.position!.at, now)}`, detail: `${child.name} a pu bouger depuis.` };
    case 'recent': {
      const place = child.insideZones[0];
      if (place) return { tone: 'ok', icon: 'location', title: placeText(place), detail: seen };
      return { tone: 'accent', icon: 'location', title: child.zoneCount ? 'En dehors de vos lieux' : 'Sur la carte', detail: seen };
    }
  }
}

export const isUrgent = (a: Alert) => !a.resolvedAt && (a.type === 'sos' || a.type === 'zone_exit' || a.type === 'device_offline');

export function describeAlert(a: Alert): { tone: Tone; icon: string; title: string } {
  switch (a.type) {
    case 'sos': return { tone: 'danger', icon: 'alert-circle', title: `${a.childName} demande de l’aide` };
    case 'zone_exit': return { tone: 'danger', icon: 'exit-outline', title: `${a.childName} a quitté « ${a.zoneName} »` };
    case 'zone_entry': return { tone: 'ok', icon: 'enter-outline', title: `${a.childName} : arrivée à « ${a.zoneName} »` };
    case 'device_offline': return { tone: 'warn', icon: 'cloud-offline-outline', title: `Plus de nouvelles ${de(a.childName)}` };
    case 'battery_low': return { tone: 'warn', icon: 'battery-dead-outline', title: `Puce ${de(a.childName)} à recharger (${a.battery} %)` };
  }
}
export const distanceText = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);
export function durationText(s: number): string {
  const min = Math.max(1, Math.round(s / 60));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
}
