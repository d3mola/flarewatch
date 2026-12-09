import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  API_HOST: z.string().default('0.0.0.0'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  SESSION_COOKIE_NAME: z.string().min(1).default('flarewatch_session'),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  DATABASE_URL: z.string().optional(),
  REDIS_URL: z.string().optional(),
});

export type ApiEnv = z.infer<typeof EnvSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): ApiEnv {
  return EnvSchema.parse(source);
}

export function shouldUseSecureCookies(env: ApiEnv): boolean {
  if (env.COOKIE_SECURE !== undefined) {
    return env.COOKIE_SECURE;
  }
  if (env.NODE_ENV !== 'production') {
    return false;
  }
  return !(
    env.WEB_ORIGIN.startsWith('http://localhost') ||
    env.WEB_ORIGIN.startsWith('http://127.0.0.1')
  );
}
