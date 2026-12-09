import swagger from '@fastify/swagger';
import scalarApiReference from '@scalar/fastify-api-reference';
import type { FastifyInstance } from 'fastify';
import { jsonSchemaTransform } from 'fastify-type-provider-zod';

export async function registerOpenApi(app: FastifyInstance): Promise<void> {
  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'Flarewatch API',
        description:
          'Incident Management & On-Call Platform HTTP API powered by Fastify and Zod.',
        version: '0.1.0',
      },
      tags: [
        { name: 'Health', description: 'Liveness and readiness probes' },
        { name: 'Auth', description: 'Session authentication and workspaces' },
        { name: 'Services', description: 'Monitored services and integration keys' },
        {
          name: 'Ingestion',
          description: 'Inbound webhook alert ingestion and simulator',
        },
        { name: 'Incidents', description: 'Incident lifecycle, timeline, and notes' },
      ],
    },
    transform: jsonSchemaTransform,
  });

  await app.register(scalarApiReference, {
    routePrefix: '/docs',
    configuration: {
      title: 'Flarewatch API Reference',
    },
  });
}
