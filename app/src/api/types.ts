export interface Point { lat: number; lng: number }
export type Role = 'primary' | 'secondary';
export type ZoneKind = 'home' | 'school' | 'family' | 'other';
export interface User { id: string; fullName: string; phone: string; email: string | null; country: string }
export interface Child {
  id: string;
  name: string;
  birthYear: number | null;
  color: string;
  role: Role;
  receivesAlerts: boolean;
  insideZones: { id: string; name: string; kind: ZoneKind }[];
  zoneCount: number;
  device: { serialEnd: string; battery: number | null; lastSeenAt: string | null; offlineSince: string | null; intervalSec: number } | null;
  position: (Point & { accuracyM: number | null; at: string }) | null;
}
export interface Zone extends Point {
  id: string;
  name: string;
  kind: ZoneKind;
  radiusM: number;
  notifyExit: boolean;
  notifyEntry: boolean;
  active: boolean;
}
export type AlertType = 'zone_exit' | 'zone_entry' | 'sos' | 'device_offline' | 'battery_low';
export interface Alert {
  id: string;
  childId: string;
  childName: string;
  type: AlertType;
  zoneName: string | null;
  battery: number | null;
  lat: number | null;
  lng: number | null;
  occurredAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
  acks: { userId: string; name: string; at: string }[];
  seen: boolean;
}
export interface Member { userId: string; fullName: string; phone: string; role: Role; receivesAlerts: boolean; me: boolean }
export interface Invitation { id: string; label: string; status: 'pending' | 'declined'; expiresAt: string }
export interface Session { id: string; label: string; lastUsedAt: string; current: boolean }
export interface Route { distanceM: number; durationS: number; polyline: string; steps: { text: string; maneuver: string; distanceM: number }[] }
export interface Report {
  childName: string;
  from: string;
  to: string;
  totals: { distanceM: number; alerts: number; daysWithData: number };
  days: {
    date: string; firstAt: string | null; lastAt: string | null; distanceM: number; silentMinutes: number; alerts: number;
    events: { zoneName: string; type: 'zone_exit' | 'zone_entry'; at: string }[];
  }[];
}
