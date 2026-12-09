import {
  INCIDENT_STATUS_TRANSITIONS,
  type AddIncidentNote,
  type CreateIncidentInput,
  type IncidentDetailResponse,
  type IncidentEventItem,
  type IncidentSummary,
  type ListIncidentsQuery,
  type ListIncidentsResponse,
  type TransitionIncidentStatus,
  type UpdateIncidentInput,
} from '@flarewatch/contracts';
import { AppError } from '../../lib/errors.js';
import type { IncidentsRepository } from './repository.js';

export interface IncidentsService {
  listIncidents: (
    workspaceId: string,
    query: ListIncidentsQuery,
  ) => Promise<ListIncidentsResponse>;
  getIncidentDetail: (
    workspaceId: string,
    incidentId: string,
  ) => Promise<IncidentDetailResponse>;
  createIncident: (
    workspaceId: string,
    actorUserId: string,
    input: CreateIncidentInput,
  ) => Promise<IncidentSummary>;
  transitionStatus: (
    workspaceId: string,
    incidentId: string,
    actorUserId: string,
    input: TransitionIncidentStatus,
  ) => Promise<IncidentSummary>;
  updateIncident: (
    workspaceId: string,
    incidentId: string,
    actorUserId: string,
    input: UpdateIncidentInput,
  ) => Promise<IncidentSummary>;
  addNote: (
    workspaceId: string,
    incidentId: string,
    actorUserId: string,
    input: AddIncidentNote,
  ) => Promise<IncidentEventItem>;
}

export function createIncidentsService(
  repository: IncidentsRepository,
): IncidentsService {
  return {
    async listIncidents(workspaceId, query) {
      const { items, total } = await repository.list(workspaceId, query);
      return {
        items,
        total,
        page: query.page,
        pageSize: query.pageSize,
      };
    },

    async getIncidentDetail(workspaceId, incidentId) {
      const incident = await repository.findById(workspaceId, incidentId);
      if (!incident) {
        throw new AppError({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'Incident not found.',
        });
      }

      const [alertsList, eventsList] = await Promise.all([
        repository.listAlerts(workspaceId, incidentId),
        repository.listEvents(workspaceId, incidentId),
      ]);

      return {
        incident,
        allowedTransitions: [...INCIDENT_STATUS_TRANSITIONS[incident.status]],
        alerts: alertsList,
        events: eventsList,
      };
    },

    async createIncident(workspaceId, actorUserId, input) {
      const exists = await repository.serviceExistsInWorkspace(
        workspaceId,
        input.serviceId,
      );
      if (!exists) {
        throw new AppError({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'Service not found in active workspace.',
        });
      }

      return repository.createManual({
        workspaceId,
        actorUserId,
        data: input,
      });
    },

    async transitionStatus(workspaceId, incidentId, actorUserId, input) {
      return repository.transitionStatus({
        workspaceId,
        incidentId,
        actorUserId,
        toStatus: input.status,
        message: input.message,
      });
    },

    async updateIncident(workspaceId, incidentId, actorUserId, input) {
      const existing = await repository.findById(workspaceId, incidentId);
      if (!existing) {
        throw new AppError({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'Incident not found.',
        });
      }

      if (input.assigneeId) {
        const isMember = await repository.userExistsInWorkspace(
          workspaceId,
          input.assigneeId,
        );
        if (!isMember) {
          throw new AppError({
            statusCode: 400,
            code: 'VALIDATION_ERROR',
            message: 'Assignee must be a member of the active workspace.',
          });
        }
      }

      return repository.updateMetadata({
        workspaceId,
        incidentId,
        actorUserId,
        currentSeverity: existing.severity,
        currentAssigneeId: existing.assigneeId,
        severity: input.severity,
        assigneeId: input.assigneeId,
        title: input.title,
        description: input.description,
      });
    },

    async addNote(workspaceId, incidentId, actorUserId, input) {
      const existing = await repository.findById(workspaceId, incidentId);
      if (!existing) {
        throw new AppError({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'Incident not found.',
        });
      }

      return repository.addNote({
        workspaceId,
        incidentId,
        actorUserId,
        message: input.message,
      });
    },
  };
}
