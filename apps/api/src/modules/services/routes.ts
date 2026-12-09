import {
  CreatedIntegrationResponseSchema,
  CreateIntegrationSchema,
  CreateServiceSchema,
  ListServicesResponseSchema,
  ServiceDetailResponseSchema,
  ServiceSummarySchema,
  UpdateServiceSchema,
} from '@flarewatch/contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../plugins/auth.js';
import type { ServicesService } from './service.js';

export function registerServicesRoutes(
  app: FastifyInstance,
  servicesService: ServicesService,
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    '/v1/services',
    {
      schema: {
        tags: ['Services'],
        summary: 'List monitored services in the active workspace',
        response: {
          200: ListServicesResponseSchema,
        },
      },
    },
    async (request) => {
      const auth = requireAuth(request);
      const items = await servicesService.listServices(
        auth.activeWorkspace.workspaceId,
      );
      return { items };
    },
  );

  typedApp.post(
    '/v1/services',
    {
      schema: {
        tags: ['Services'],
        summary: 'Create a monitored service',
        body: CreateServiceSchema,
        response: {
          201: ServiceSummarySchema,
        },
      },
    },
    async (request, reply) => {
      const auth = requireRole(request, 'admin');
      const created = await servicesService.createService(
        auth.activeWorkspace.workspaceId,
        request.body,
      );
      return reply.status(201).send(created);
    },
  );

  typedApp.get(
    '/v1/services/:serviceId',
    {
      schema: {
        tags: ['Services'],
        summary: 'Get service details and webhook integration keys',
        params: z.object({ serviceId: z.uuid() }),
        response: {
          200: ServiceDetailResponseSchema,
        },
      },
    },
    async (request) => {
      const auth = requireAuth(request);
      return servicesService.getServiceDetail(
        auth.activeWorkspace.workspaceId,
        request.params.serviceId,
      );
    },
  );

  typedApp.patch(
    '/v1/services/:serviceId',
    {
      schema: {
        tags: ['Services'],
        summary: 'Update a monitored service',
        params: z.object({ serviceId: z.uuid() }),
        body: UpdateServiceSchema,
        response: {
          200: ServiceSummarySchema,
        },
      },
    },
    async (request) => {
      const auth = requireRole(request, 'admin');
      return servicesService.updateService(
        auth.activeWorkspace.workspaceId,
        request.params.serviceId,
        request.body,
      );
    },
  );

  typedApp.delete(
    '/v1/services/:serviceId',
    {
      schema: {
        tags: ['Services'],
        summary: 'Delete a monitored service with no incidents',
        params: z.object({ serviceId: z.uuid() }),
        response: {
          204: z.undefined(),
        },
      },
    },
    async (request, reply) => {
      const auth = requireRole(request, 'admin');
      await servicesService.deleteService(
        auth.activeWorkspace.workspaceId,
        request.params.serviceId,
      );
      return reply.status(204).send();
    },
  );

  typedApp.post(
    '/v1/services/:serviceId/integrations',
    {
      schema: {
        tags: ['Services'],
        summary: 'Generate a scoped webhook integration key for a service',
        params: z.object({ serviceId: z.uuid() }),
        body: CreateIntegrationSchema,
        response: {
          201: CreatedIntegrationResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const auth = requireRole(request, 'admin');
      const created = await servicesService.createIntegration(
        auth.activeWorkspace.workspaceId,
        request.params.serviceId,
        request.body,
      );
      return reply.status(201).send(created);
    },
  );

  typedApp.delete(
    '/v1/services/:serviceId/integrations/:integrationId',
    {
      schema: {
        tags: ['Services'],
        summary: 'Revoke a webhook integration key',
        params: z.object({
          serviceId: z.uuid(),
          integrationId: z.uuid(),
        }),
        response: {
          204: z.undefined(),
        },
      },
    },
    async (request, reply) => {
      const auth = requireRole(request, 'admin');
      await servicesService.revokeIntegration(
        auth.activeWorkspace.workspaceId,
        request.params.serviceId,
        request.params.integrationId,
      );
      return reply.status(204).send();
    },
  );
}
