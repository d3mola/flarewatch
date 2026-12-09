import {
  InboundAlertPayloadSchema,
  IngestAlertResponseSchema,
  SimulateAlertRequestSchema,
  SimulateAlertResponseSchema,
} from '@flarewatch/contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireRole } from '../../plugins/auth.js';
import type { IngestService } from './service.js';

export function registerIngestRoutes(
  app: FastifyInstance,
  ingestService: IngestService,
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/v1/ingest/:integrationKey',
    {
      schema: {
        tags: ['Ingestion'],
        summary: 'Ingest an inbound alert webhook using a scoped integration key',
        params: z.object({ integrationKey: z.string().min(8) }),
        body: InboundAlertPayloadSchema,
        response: {
          200: IngestAlertResponseSchema,
          201: IngestAlertResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const result = await ingestService.ingestByIntegrationKey(
        request.params.integrationKey,
        request.body,
      );
      return reply
        .status(result.outcome === 'created' ? 201 : 200)
        .send(result);
    },
  );

  typedApp.post(
    '/v1/simulator/fire',
    {
      schema: {
        tags: ['Ingestion'],
        summary: 'Trigger simulated single or burst alerts for a service',
        body: SimulateAlertRequestSchema,
        response: {
          200: SimulateAlertResponseSchema,
        },
      },
    },
    async (request) => {
      const auth = requireRole(request, 'responder');
      const results = await ingestService.simulateAlerts(
        auth.activeWorkspace.workspaceId,
        request.body,
      );
      return { results };
    },
  );
}
