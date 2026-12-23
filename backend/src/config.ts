import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(3000),
  DATABASE_URL: z.string().optional(),
  LOCAL_DB_DIR: z.string().default('./.data/db'),
  WEB_DIR: z.string().optional(),
  WEB_ORIGINS: z.string().default(''),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  GATEWAY_SECRET: z.string().min(24).optional(),
  GOOGLE_MAPS_API_KEY: z.string().min(1).optional(),
  EXPO_ACCESS_TOKEN: z.string().min(1).optional(),
  SMTP_URL: z.string().min(1).optional(),
  MAIL_FROM: z.string().default('SafeKid <no-reply@localhost>'),
});

export interface Config extends z.infer<typeof schema> {
  isProduction: boolean;
  webOrigins: string[];
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const filled = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== ''));
  const parsed = schema.safeParse(filled);
  if (!parsed.success) throw new Error(`Configuration invalide :\n${z.prettifyError(parsed.error)}`);
  const c = parsed.data;
  const isProduction = c.NODE_ENV === 'production';
  if (isProduction && !c.DATABASE_URL) throw new Error('DATABASE_URL est obligatoire en production.');
  return {
    ...c,
    isProduction,
    webOrigins: c.WEB_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
  };
}
