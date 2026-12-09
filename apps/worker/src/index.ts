import { existsSync } from 'node:fs';
import path from 'node:path';
import pino from 'pino';
import { loadWorkerEnv } from './lib/env.js';
import { PUBSUB_CHANNELS, QUEUE_NAMES } from './queues/constants.js';

for (const candidate of [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '../../.env'),
]) {
  if (existsSync(candidate)) {
    process.loadEnvFile(candidate);
    break;
  }
}

function startWorker(): void {
  const env = loadWorkerEnv();
  const logger = pino({
    level: env.LOG_LEVEL,
    ...(env.NODE_ENV === 'development'
      ? {
          transport: {
            target: 'pino-pretty',
            options: {
              colorize: true,
              translateTime: 'SYS:standard',
              ignore: 'pid,hostname',
            },
          },
        }
      : {}),
  });

  logger.info(
    {
      queues: Object.values(QUEUE_NAMES),
      pubsubChannel: PUBSUB_CHANNELS.INCIDENT_EVENTS,
      redisUrl: env.REDIS_URL,
    },
    'Flarewatch background worker started',
  );

  const keepAlive = setInterval(() => {
    logger.debug('Worker heartbeat');
  }, 60_000);

  const shutdown = (signal: string): void => {
    logger.info({ signal }, 'Shutting down Flarewatch worker');
    clearInterval(keepAlive);
    process.exit(0);
  };

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}

startWorker();
