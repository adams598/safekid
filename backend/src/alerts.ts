import { Queryable } from './db';

export type AlertType = 'zone_exit' | 'zone_entry' | 'sos' | 'device_offline' | 'battery_low';
export interface NewAlert {
  childId: string;
  type: AlertType;
  dedupeKey: string;
  occurredAt: Date;
  zoneId?: string;
  zoneName?: string;
  battery?: number;
  lat?: number | null;
  lng?: number | null;
  resolved?: boolean;
  push?: boolean;
}

export async function createAlert(q: Queryable, a: NewAlert, now: Date): Promise<string | null> {
  const [row] = await q.query(
    `INSERT INTO alerts (child_id, type, zone_id, zone_name, battery, lat, lng, occurred_at, created_at, dedupe_key, resolved_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (dedupe_key) DO NOTHING RETURNING id`,
    [a.childId, a.type, a.zoneId ?? null, a.zoneName ?? null, a.battery ?? null, a.lat ?? null, a.lng ?? null,
      a.occurredAt, now, a.dedupeKey, a.resolved ? now : null],
  );
  if (!row) return null;
  if (a.push !== false) await queuePush(q, row.id, 0, now);
  return row.id;
}

/** An SOS ignores the "receive alerts" preference: every parent is told. */
export async function queuePush(q: Queryable, alertId: string, round: number, now: Date): Promise<void> {
  await q.query(
    `INSERT INTO push_jobs (alert_id, push_token_id, round, next_attempt_at, expires_at)
     SELECT a.id, t.id, $2::int, $3::timestamptz, $3::timestamptz + interval '1 hour'
     FROM alerts a
     JOIN memberships m ON m.child_id = a.child_id AND (m.receives_alerts OR a.type = 'sos')
     JOIN push_tokens t ON t.user_id = m.user_id
     WHERE a.id = $1
     ON CONFLICT DO NOTHING`,
    [alertId, round, now],
  );
}

const elide = (name: string) => (/^[aeiouyhàâäéèêëîïôöùûü]/i.test(name) ? `d’${name}` : `de ${name}`);

export function pushText(a: {
  type: AlertType; child_name: string; zone_name: string | null; battery: number | null; occurred_at: Date; timezone: string;
}): { title: string; body: string } {
  const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: a.timezone })
    .format(a.occurred_at).replace(':', ' h ');
  switch (a.type) {
    case 'zone_exit':
      return { title: `${a.child_name} a quitté « ${a.zone_name} »`, body: `À ${time}. Touchez pour voir où aller.` };
    case 'zone_entry':
      return { title: `${a.child_name} : arrivée à « ${a.zone_name} »`, body: `À ${time}.` };
    case 'sos':
      return { title: `SOS : ${a.child_name} demande de l’aide`, body: `Bouton SOS pressé à ${time}. Touchez pour agir.` };
    case 'device_offline':
      return { title: `Plus de nouvelles ${elide(a.child_name)}`, body: `La puce ne répond plus depuis ${time}.` };
    case 'battery_low':
      return { title: `Puce ${elide(a.child_name)} à recharger`, body: `Il reste ${a.battery} % de batterie.` };
  }
}
