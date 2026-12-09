import {
  AddIncidentNoteSchema,
  CreateIncidentSchema,
  IncidentDetailResponseSchema,
  IncidentEventItemSchema,
  IncidentSummarySchema,
  ListIncidentsQuerySchema,
  ListIncidentsResponseSchema,
  TransitionIncidentStatusSchema,
  UpdateIncidentSchema,
} from '@flarewatch/contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../plugins/auth.js';
import type { IncidentsService } from './service.js';

export function registerIncidentsRoutes(
  app: FastifyInstance,
  incidentsService: IncidentsService,
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    '/v1/incidents',
    {
      schema: {
        tags: ['Incidents'],
        summary: 'List filtered incidents in the active workspace',
        querystring: ListIncidentsQuerySchema,
        response: {
          200: ListIncidentsResponseSchema,
        },
      },
    },
    async (request) => {
      const auth = requireAuth(request);
      return incidentsService.listIncidents(
        auth.activeWorkspace.workspaceId,
        request.query,
      );
    },
  );

  typedApp.post(
    '/v1/incidents',
    {
      schema: {
        tags: ['Incidents'],
        summary: 'Declare a new incident manually',
        body: CreateIncidentSchema,
        response: {
          201: IncidentSummarySchema,
        },
      },
    },
    async (request, reply) => {
      const auth = requireRole(request, 'responder');
      const created = await incidentsService.createIncident(
        auth.activeWorkspace.workspaceId,
        auth.user.id,
        request.body,
      );
      return reply.status(201).send(created);
    },
  );

  typedApp.get(
    '/v1/incidents/:incidentId',
    {
      schema: {
        tags: ['Incidents'],
        summary: 'Get incident war room detail, alerts, and audit timeline',
        params: z.object({ incidentId: z.uuid() }),
        response: {
          200: IncidentDetailResponseSchema,
        },
      },
    },
    async (request) => {
      const auth = requireAuth(request);
      return incidentsService.getIncidentDetail(
        auth.activeWorkspace.workspaceId,
        request.params.incidentId,
      );
    },
  );

  typedApp.post(
    '/v1/incidents/:incidentId/transition',
    {
      schema: {
        tags: ['Incidents'],
        summary: 'Transition an incident through the lifecycle state machine',
        params: z.object({ incidentId: z.uuid() }),
        body: TransitionIncidentStatusSchema,
        response: {
          200: IncidentSummarySchema,
        },
      },
    },
    async (request) => {
      const auth = requireRole(request, 'responder');
      return incidentsService.transitionStatus(
        auth.activeWorkspace.workspaceId,
        request.params.incidentId,
        auth.user.id,
        request.body,
      );
    },
  );

  typedApp.patch(
    '/v1/incidents/:incidentId',
    {
      schema: {
        tags: ['Incidents'],
        summary: 'Update incident severity, assignee, or metadata',
        params: z.object({ incidentId: z.uuid() }),
        body: UpdateIncidentSchema,
        response: {
          200: IncidentSummarySchema,
        },
      },
    },
    async (request) => {
      const auth = requireRole(request, 'responder');
      return incidentsService.updateIncident(
        auth.activeWorkspace.workspaceId,
        request.params.incidentId,
        auth.user.id,
        request.body,
      );
    },
  );

  typedApp.post(
    '/v1/incidents/:incidentId/notes',
    {
      schema: {
        tags: ['Incidents'],
        summary: 'Append a responder note to the incident audit timeline',
        params: z.object({ incidentId: z.uuid() }),
        body: AddIncidentNoteSchema,
        response: {
          201: IncidentEventItemSchema,
        },
      },
    },
    async (request, reply) => {
      const auth = requireRole(request, 'responder');
      const event = await incidentsService.addNote(
        auth.activeWorkspace.workspaceId,
        request.params.incidentId,
        auth.user.id,
        request.body,
      );
      return reply.status(201).send(event);
    },
  );
}
