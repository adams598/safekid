import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { Pool } from 'pg';

export type Row = Record<string, any>;
export interface Queryable {
  query<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]>;
}
export interface Db extends Queryable {
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

function fromPool(pool: Pool): Db {
  return {
    query: async (sql, params) => (await pool.query(sql, params)).rows,
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn({ query: async (sql, params) => (await client.query(sql, params)).rows as any });
        await client.query('COMMIT');
        return result;
      } catch (e) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw e;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

function fromPGlite(lite: PGlite): Db {
  return {
    query: async (sql, params) => (await lite.query(sql, params as any[])).rows as any,
    tx: (fn) =>
      lite.transaction((t) =>
        fn({ query: async (sql, params) => (await t.query(sql, params as any[])).rows as any }),
      ) as Promise<any>,
    close: () => lite.close(),
  };
}

export async function openDb(opts: { url?: string; localDir?: string }): Promise<Db> {
  if (opts.url) {
    const pool = new Pool({ connectionString: opts.url, max: 10 });
    pool.on('error', (e) => console.error('PostgreSQL :', e.message));
    return fromPool(pool);
  }
  if (opts.localDir) fs.mkdirSync(path.dirname(opts.localDir), { recursive: true });
  try {
    return fromPGlite(await PGlite.create(opts.localDir));
  } catch {
    throw new Error(`La base locale ne s’ouvre pas. Pour repartir de zéro, supprimez le dossier ${opts.localDir}`);
  }
}

export async function migrate(db: Db): Promise<void> {
  const dir = path.join(__dirname, '../migrations');
  await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)');
  const done = new Set((await db.query('SELECT name FROM schema_migrations')).map((r) => r.name));
  for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    if (done.has(name)) continue;
    const statements = fs.readFileSync(path.join(dir, name), 'utf8').split(/;\s*(?:\n|$)/).filter((s) => s.trim());
    await db.tx(async (q) => {
      for (const s of statements) await q.query(s);
      await q.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
    });
  }
}
