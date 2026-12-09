import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import type { DatabaseClient } from '@flarewatch/db';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod';
import { loadEnv, type ApiEnv } from './lib/env.js';
import { createAuthRepository } from './modules/auth/repository.js';
import { registerAuthRoutes } from './modules/auth/routes.js';
import { createAuthService } from './modules/auth/service.js';
import {
  createHealthRepository,
  type HealthRepository,
} from './modules/health/repository.js';
import { registerHealthRoutes } from './modules/health/routes.js';
import { createHealthService } from './modules/health/service.js';
import { createIncidentsRepository } from './modules/incidents/repository.js';
import { registerIncidentsRoutes } from './modules/incidents/routes.js';
import { createIncidentsService } from './modules/incidents/service.js';
import { createIngestRepository } from './modules/ingest/repository.js';
import { registerIngestRoutes } from './modules/ingest/routes.js';
import { createIngestService } from './modules/ingest/service.js';
import { createServicesRepository } from './modules/services/repository.js';
import { registerServicesRoutes } from './modules/services/routes.js';
import { createServicesService } from './modules/services/service.js';
import { registerAuthPlugin } from './plugins/auth.js';
import { registerErrorHandler } from './plugins/error-handler.js';
import { registerOpenApi } from './plugins/openapi.js';

export interface BuildAppOptions {
  env?: ApiEnv;
  dbClient?: DatabaseClient;
  healthRepository?: HealthRepository;
}

export async function buildApp(
  options: BuildAppOptions = {},
): Promise<FastifyInstance> {
  const env = options.env ?? loadEnv();

  const app = Fastify({
    logger:
      env.NODE_ENV === 'test'
        ? false
        : {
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
          },
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(cors, {
    origin: env.WEB_ORIGIN,
    credentials: true,
  });

  await app.register(cookie);
  registerErrorHandler(app);
  await registerOpenApi(app);

  registerAuthPlugin(app, { db: options.dbClient?.db, env });

  const healthRepository =
    options.healthRepository ??
    createHealthRepository({
      dbClient: options.dbClient,
      redisUrl: env.REDIS_URL,
    });
  const healthService = createHealthService(healthRepository);
  registerHealthRoutes(app, healthService);

  if (options.dbClient) {
    const { db } = options.dbClient;

    const authService = createAuthService(createAuthRepository(db), env);
    registerAuthRoutes(app, authService, env);

    const servicesService = createServicesService(createServicesRepository(db));
    registerServicesRoutes(app, servicesService);

    const ingestService = createIngestService(createIngestRepository(db));
    registerIngestRoutes(app, ingestService);

    const incidentsService = createIncidentsService(
      createIncidentsRepository(db),
    );
    registerIncidentsRoutes(app, incidentsService);
  }

  return app;
}
