import {
  HealthResponseSchema,
  ReadinessResponseSchema,
} from '@flarewatch/contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { HealthService } from './service.js';

export function registerHealthRoutes(
  app: FastifyInstance,
  healthService: HealthService,
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    '/healthz',
    {
      schema: {
        tags: ['Health'],
        summary: 'Liveness probe',
        response: {
          200: HealthResponseSchema,
        },
      },
    },
    async () => healthService.getLiveness(),
  );

  typedApp.get(
    '/readyz',
    {
      schema: {
        tags: ['Health'],
        summary: 'Readiness probe',
        response: {
          200: ReadinessResponseSchema,
          503: ReadinessResponseSchema,
        },
      },
    },
    async (_request, reply) => {
      const { isReady, payload } = await healthService.getReadiness();
      return reply.status(isReady ? 200 : 503).send(payload);
    },
  );
}
