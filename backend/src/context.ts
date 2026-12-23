import { Config } from './config';
import { Db } from './db';

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data: Record<string, string>;
  sound: 'default';
  priority: 'high';
  channelId: string;
  ttl: number;
}
export type PushResult = { ok: true; id: string } | { ok: false; error: string; permanent: boolean };

export interface PushProvider {
  send(messages: PushMessage[]): Promise<PushResult[]>;
  receipts(ids: string[]): Promise<Record<string, PushResult>>;
}

export interface Context {
  config: Config;
  db: Db;
  now: () => Date;
  push: PushProvider;
  sendMail: ((to: string, subject: string, text: string) => Promise<void>) | null;
  notifyUsers: (userIds: string[], event: { childId: string; reason: string }) => void;
  disconnectSession: (sessionId: string) => void;
  fetch: typeof fetch;
}

export async function notifyMembers(ctx: Context, childId: string, reason: string): Promise<void> {
  const rows = await ctx.db.query('SELECT user_id FROM memberships WHERE child_id = $1', [childId]);
  ctx.notifyUsers(rows.map((r) => r.user_id), { childId, reason });
}
