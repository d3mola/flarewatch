import { existsSync } from 'node:fs';
import path from 'node:path';
import { createDatabaseClient } from '@flarewatch/db';
import { buildApp } from './app.js';
import { loadEnv } from './lib/env.js';

for (const candidate of [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '../../.env'),
]) {
  if (existsSync(candidate)) {
    process.loadEnvFile(candidate);
    break;
  }
}

async function start(): Promise<void> {
  const env = loadEnv();
  const dbClient = env.DATABASE_URL
    ? createDatabaseClient(env.DATABASE_URL)
    : undefined;

  const app = await buildApp({ env, dbClient });

  const shutdown = async (signal: string): Promise<void> => {
    app.log.info({ signal }, 'Received shutdown signal, closing API server');
    try {
      await app.close();
      await dbClient?.close();
      app.log.info('API server closed cleanly');
      process.exit(0);
    } catch (error) {
      app.log.error({ err: error }, 'Error during graceful shutdown');
      process.exit(1);
    }
  };

  process.once('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.once('SIGTERM', () => {
    void shutdown('SIGTERM');
  });

  await app.listen({
    host: env.API_HOST,
    port: env.API_PORT,
  });
}

start().catch((error: unknown) => {
  console.error('Failed to start Flarewatch API:', error);
  process.exit(1);
});
