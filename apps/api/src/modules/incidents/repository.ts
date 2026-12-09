import {
  canTransitionIncidentStatus,
  INCIDENT_STATUS_TRANSITIONS,
  type AlertItem,
  type CreateIncidentInput,
  type IncidentEventItem,
  type IncidentSeverity,
  type IncidentSortField,
  type IncidentStatus,
  type IncidentSummary,
  type ListIncidentsQuery,
  type SortDirection,
} from '@flarewatch/contracts';
import {
  alerts,
  incidentEvents,
  incidents,
  services,
  users,
  workspaceMembers,
  type Database,
} from '@flarewatch/db';
import { and, asc, desc, eq, ilike, ne, or, sql } from 'drizzle-orm';
import { AppError, isPgErrorCode } from '../../lib/errors.js';

export interface IncidentsRepository {
  list: (
    workspaceId: string,
    query: ListIncidentsQuery,
  ) => Promise<{ items: IncidentSummary[]; total: number }>;
  findById: (
    workspaceId: string,
    incidentId: string,
  ) => Promise<IncidentSummary | null>;
  listAlerts: (workspaceId: string, incidentId: string) => Promise<AlertItem[]>;
  listEvents: (
    workspaceId: string,
    incidentId: string,
  ) => Promise<IncidentEventItem[]>;
  serviceExistsInWorkspace: (
    workspaceId: string,
    serviceId: string,
  ) => Promise<boolean>;
  userExistsInWorkspace: (
    workspaceId: string,
    userId: string,
  ) => Promise<boolean>;
  createManual: (input: {
    workspaceId: string;
    actorUserId: string;
    data: CreateIncidentInput;
  }) => Promise<IncidentSummary>;
  transitionStatus: (input: {
    workspaceId: string;
    incidentId: string;
    actorUserId: string;
    toStatus: IncidentStatus;
    message?: string;
  }) => Promise<IncidentSummary>;
  updateMetadata: (input: {
    workspaceId: string;
    incidentId: string;
    actorUserId: string;
    currentSeverity: IncidentSeverity;
    currentAssigneeId: string | null;
    severity?: IncidentSeverity;
    assigneeId?: string | null;
    title?: string;
    description?: string | null;
  }) => Promise<IncidentSummary>;
  addNote: (input: {
    workspaceId: string;
    incidentId: string;
    actorUserId: string;
    message: string;
  }) => Promise<IncidentEventItem>;
}

interface JoinedIncidentRow {
  id: string;
  workspaceId: string;
  serviceId: string;
  serviceName: string;
  serviceSlug: string;
  incidentNumber: number;
  title: string;
  description: string | null;
  status: IncidentStatus;
  severity: IncidentSeverity;
  dedupKey: string | null;
  assigneeId: string | null;
  assigneeName: string | null;
  alertCount: number;
  triggeredAt: Date;
  acknowledgedAt: Date | null;
  resolvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

function mapIncidentSummary(row: JoinedIncidentRow): IncidentSummary {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    serviceId: row.serviceId,
    serviceName: row.serviceName,
    serviceSlug: row.serviceSlug,
    incidentNumber: row.incidentNumber,
    title: row.title,
    description: row.description,
    status: row.status,
    severity: row.severity,
    dedupKey: row.dedupKey,
    assigneeId: row.assigneeId,
    assigneeName: row.assigneeName,
    alertCount: row.alertCount,
    triggeredAt: row.triggeredAt.toISOString(),
    acknowledgedAt: row.acknowledgedAt ? row.acknowledgedAt.toISOString() : null,
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function resolveOrderBy(sortBy: IncidentSortField, sortDir: SortDirection) {
  const direction = sortDir === 'asc' ? asc : desc;
  switch (sortBy) {
    case 'severity':
      return [direction(incidents.severity), desc(incidents.triggeredAt)];
    case 'status':
      return [direction(incidents.status), desc(incidents.triggeredAt)];
    case 'incidentNumber':
      return [direction(incidents.incidentNumber)];
    case 'alertCount':
      return [direction(incidents.alertCount), desc(incidents.triggeredAt)];
    case 'triggeredAt':
    default:
      return [direction(incidents.triggeredAt), desc(incidents.incidentNumber)];
  }
}

export function createIncidentsRepository(db: Database): IncidentsRepository {
  async function selectIncidentById(
    workspaceId: string,
    incidentId: string,
  ): Promise<IncidentSummary | null> {
    const [row] = await db
      .select({
        id: incidents.id,
        workspaceId: incidents.workspaceId,
        serviceId: incidents.serviceId,
        serviceName: services.name,
        serviceSlug: services.slug,
        incidentNumber: incidents.incidentNumber,
        title: incidents.title,
        description: incidents.description,
        status: incidents.status,
        severity: incidents.severity,
        dedupKey: incidents.dedupKey,
        assigneeId: incidents.assigneeId,
        assigneeName: users.name,
        alertCount: incidents.alertCount,
        triggeredAt: incidents.triggeredAt,
        acknowledgedAt: incidents.acknowledgedAt,
        resolvedAt: incidents.resolvedAt,
        createdAt: incidents.createdAt,
        updatedAt: incidents.updatedAt,
      })
      .from(incidents)
      .innerJoin(services, eq(incidents.serviceId, services.id))
      .leftJoin(users, eq(incidents.assigneeId, users.id))
      .where(
        and(eq(incidents.workspaceId, workspaceId), eq(incidents.id, incidentId)),
      )
      .limit(1);

    return row ? mapIncidentSummary(row) : null;
  }

  return {
    async list(workspaceId, query) {
      const conditions = [eq(incidents.workspaceId, workspaceId)];

      if (query.status) {
        conditions.push(eq(incidents.status, query.status));
      }
      if (query.severity) {
        conditions.push(eq(incidents.severity, query.severity));
      }
      if (query.serviceId) {
        conditions.push(eq(incidents.serviceId, query.serviceId));
      }
      if (query.search && query.search.trim().length > 0) {
        const pattern = `%${query.search.trim()}%`;
        conditions.push(
          or(
            ilike(incidents.title, pattern),
            ilike(incidents.dedupKey, pattern),
            ilike(services.name, pattern),
          )!,
        );
      }

      const whereClause = and(...conditions);
      const offset = (query.page - 1) * query.pageSize;

      const [countRow] = await db
        .select({ total: sql<number>`count(*)::int` })
        .from(incidents)
        .innerJoin(services, eq(incidents.serviceId, services.id))
        .where(whereClause);

      const rows = await db
        .select({
          id: incidents.id,
          workspaceId: incidents.workspaceId,
          serviceId: incidents.serviceId,
          serviceName: services.name,
          serviceSlug: services.slug,
          incidentNumber: incidents.incidentNumber,
          title: incidents.title,
          description: incidents.description,
          status: incidents.status,
          severity: incidents.severity,
          dedupKey: incidents.dedupKey,
          assigneeId: incidents.assigneeId,
          assigneeName: users.name,
          alertCount: incidents.alertCount,
          triggeredAt: incidents.triggeredAt,
          acknowledgedAt: incidents.acknowledgedAt,
          resolvedAt: incidents.resolvedAt,
          createdAt: incidents.createdAt,
          updatedAt: incidents.updatedAt,
        })
        .from(incidents)
        .innerJoin(services, eq(incidents.serviceId, services.id))
        .leftJoin(users, eq(incidents.assigneeId, users.id))
        .where(whereClause)
        .orderBy(...resolveOrderBy(query.sortBy, query.sortDir))
        .limit(query.pageSize)
        .offset(offset);

      return {
        items: rows.map(mapIncidentSummary),
        total: countRow?.total ?? 0,
      };
    },

    findById: selectIncidentById,

    async listAlerts(workspaceId, incidentId) {
      const rows = await db
        .select()
        .from(alerts)
        .where(
          and(
            eq(alerts.workspaceId, workspaceId),
            eq(alerts.incidentId, incidentId),
          ),
        )
        .orderBy(desc(alerts.receivedAt))
        .limit(50);

      return rows.map((row) => ({
        id: row.id,
        incidentId: row.incidentId,
        serviceId: row.serviceId,
        integrationId: row.integrationId,
        dedupKey: row.dedupKey,
        action: row.action,
        severity: row.severity,
        summary: row.summary,
        source: row.source,
        payload: row.payload,
        receivedAt: row.receivedAt.toISOString(),
      }));
    },

    async listEvents(workspaceId, incidentId) {
      const rows = await db
        .select({
          id: incidentEvents.id,
          incidentId: incidentEvents.incidentId,
          actorUserId: incidentEvents.actorUserId,
          actorName: users.name,
          eventType: incidentEvents.eventType,
          message: incidentEvents.message,
          metadata: incidentEvents.metadata,
          createdAt: incidentEvents.createdAt,
        })
        .from(incidentEvents)
        .leftJoin(users, eq(incidentEvents.actorUserId, users.id))
        .where(
          and(
            eq(incidentEvents.workspaceId, workspaceId),
            eq(incidentEvents.incidentId, incidentId),
          ),
        )
        .orderBy(asc(incidentEvents.createdAt));

      return rows.map((row) => ({
        id: row.id,
        incidentId: row.incidentId,
        actorUserId: row.actorUserId,
        actorName: row.actorName,
        eventType: row.eventType,
        message: row.message,
        metadata: row.metadata,
        createdAt: row.createdAt.toISOString(),
      }));
    },

    async serviceExistsInWorkspace(workspaceId, serviceId) {
      const [row] = await db
        .select({ id: services.id })
        .from(services)
        .where(
          and(eq(services.workspaceId, workspaceId), eq(services.id, serviceId)),
        )
        .limit(1);
      return Boolean(row);
    },

    async userExistsInWorkspace(workspaceId, userId) {
      const [row] = await db
        .select({ id: workspaceMembers.id })
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, workspaceId),
            eq(workspaceMembers.userId, userId),
          ),
        )
        .limit(1);
      return Boolean(row);
    },

    async createManual(input) {
      const incidentId = await db.transaction(async (tx) => {
        const now = new Date();
        await tx.execute(
          sql`SELECT pg_advisory_xact_lock(hashtext(${input.workspaceId}))`,
        );

        if (input.data.dedupKey) {
          const [existingOpen] = await tx
            .select({ id: incidents.id, incidentNumber: incidents.incidentNumber })
            .from(incidents)
            .where(
              and(
                eq(incidents.serviceId, input.data.serviceId),
                eq(incidents.dedupKey, input.data.dedupKey),
                ne(incidents.status, 'resolved'),
              ),
            )
            .limit(1);

          if (existingOpen) {
            throw new AppError({
              statusCode: 409,
              code: 'CONFLICT',
              message: `An open incident (INC-${existingOpen.incidentNumber}) already exists for this service and dedup key.`,
            });
          }
        }

        const [maxRow] = await tx
          .select({
            nextNumber: sql<number>`coalesce(max(${incidents.incidentNumber}), 0) + 1`,
          })
          .from(incidents)
          .where(eq(incidents.workspaceId, input.workspaceId));

        const incidentNumber = Number(maxRow?.nextNumber ?? 1);

        const [created] = await tx
          .insert(incidents)
          .values({
            workspaceId: input.workspaceId,
            serviceId: input.data.serviceId,
            incidentNumber,
            title: input.data.title,
            description: input.data.description ?? null,
            status: 'triggered',
            severity: input.data.severity,
            dedupKey: input.data.dedupKey ?? null,
            assigneeId: input.actorUserId,
            alertCount: 0,
            triggeredAt: now,
            createdAt: now,
            updatedAt: now,
          })
          .returning();

        if (!created) {
          throw new Error('Failed to create incident');
        }

        await tx.insert(incidentEvents).values({
          workspaceId: input.workspaceId,
          incidentId: created.id,
          actorUserId: input.actorUserId,
          eventType: 'incident_created',
          message: 'Incident declared manually',
          metadata: {
            severity: input.data.severity,
          },
          createdAt: now,
        });

        return created.id;
      });

      const hydrated = await selectIncidentById(input.workspaceId, incidentId);
      if (!hydrated) {
        throw new Error('Created incident could not be loaded');
      }
      return hydrated;
    },

    async transitionStatus(input) {
      try {
        await db.transaction(async (tx) => {
          await tx.execute(
            sql`SELECT pg_advisory_xact_lock(hashtext(${input.workspaceId}))`,
          );

          const [existing] = await tx
            .select()
            .from(incidents)
            .where(
              and(
                eq(incidents.workspaceId, input.workspaceId),
                eq(incidents.id, input.incidentId),
              ),
            )
            .limit(1);

          if (!existing) {
            throw new AppError({
              statusCode: 404,
              code: 'NOT_FOUND',
              message: 'Incident not found.',
            });
          }

          if (!canTransitionIncidentStatus(existing.status, input.toStatus)) {
            throw new AppError({
              statusCode: 409,
              code: 'INVALID_STATE_TRANSITION',
              message: `Cannot transition incident from '${existing.status}' to '${input.toStatus}'.`,
              details: {
                from: existing.status,
                to: input.toStatus,
                allowed: INCIDENT_STATUS_TRANSITIONS[existing.status],
              },
            });
          }

          const now = new Date();
          const updates: Partial<typeof incidents.$inferInsert> = {
            status: input.toStatus,
            updatedAt: now,
          };

          if (existing.acknowledgedAt === null && input.toStatus !== 'triggered') {
            updates.acknowledgedAt = now;
          }
          if (input.toStatus === 'resolved') {
            updates.resolvedAt = now;
          } else if (existing.status === 'resolved') {
            updates.resolvedAt = null;
          }

          await tx
            .update(incidents)
            .set(updates)
            .where(
              and(
                eq(incidents.workspaceId, input.workspaceId),
                eq(incidents.id, input.incidentId),
              ),
            );

          await tx.insert(incidentEvents).values({
            workspaceId: input.workspaceId,
            incidentId: input.incidentId,
            actorUserId: input.actorUserId,
            eventType: 'status_changed',
            message:
              input.message ??
              `Status changed from ${existing.status} to ${input.toStatus}`,
            metadata: {
              from: existing.status,
              to: input.toStatus,
            },
            createdAt: now,
          });
        });
      } catch (error) {
        if (isPgErrorCode(error, '23505')) {
          throw new AppError({
            statusCode: 409,
            code: 'CONFLICT',
            message:
              'Cannot reopen incident because another open incident already uses this dedup key on the same service.',
          });
        }
        throw error;
      }

      const hydrated = await selectIncidentById(
        input.workspaceId,
        input.incidentId,
      );
      if (!hydrated) {
        throw new Error('Updated incident could not be loaded');
      }
      return hydrated;
    },

    async updateMetadata(input) {
      await db.transaction(async (tx) => {
        const now = new Date();
        const updates: Partial<typeof incidents.$inferInsert> = {
          updatedAt: now,
        };

        if (input.severity !== undefined) {
          updates.severity = input.severity;
        }
        if (input.assigneeId !== undefined) {
          updates.assigneeId = input.assigneeId;
        }
        if (input.title !== undefined) {
          updates.title = input.title;
        }
        if (input.description !== undefined) {
          updates.description = input.description;
        }

        await tx
          .update(incidents)
          .set(updates)
          .where(
            and(
              eq(incidents.workspaceId, input.workspaceId),
              eq(incidents.id, input.incidentId),
            ),
          );

        if (
          input.severity !== undefined &&
          input.severity !== input.currentSeverity
        ) {
          await tx.insert(incidentEvents).values({
            workspaceId: input.workspaceId,
            incidentId: input.incidentId,
            actorUserId: input.actorUserId,
            eventType: 'severity_changed',
            message: `Severity changed from ${input.currentSeverity.toUpperCase()} to ${input.severity.toUpperCase()}`,
            metadata: {
              from: input.currentSeverity,
              to: input.severity,
            },
            createdAt: now,
          });
        }

        if (
          input.assigneeId !== undefined &&
          input.assigneeId !== input.currentAssigneeId
        ) {
          await tx.insert(incidentEvents).values({
            workspaceId: input.workspaceId,
            incidentId: input.incidentId,
            actorUserId: input.actorUserId,
            eventType: 'assignee_changed',
            message: input.assigneeId
              ? 'Incident assignee updated'
              : 'Incident unassigned',
            metadata: {
              from: input.currentAssigneeId,
              to: input.assigneeId,
            },
            createdAt: now,
          });
        }
      });

      const hydrated = await selectIncidentById(
        input.workspaceId,
        input.incidentId,
      );
      if (!hydrated) {
        throw new Error('Updated incident could not be loaded');
      }
      return hydrated;
    },

    async addNote(input) {
      const now = new Date();
      const [created] = await db
        .insert(incidentEvents)
        .values({
          workspaceId: input.workspaceId,
          incidentId: input.incidentId,
          actorUserId: input.actorUserId,
          eventType: 'note_added',
          message: input.message,
          metadata: {},
          createdAt: now,
        })
        .returning();

      if (!created) {
        throw new Error('Failed to create responder note');
      }

      const [actor] = await db
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, input.actorUserId))
        .limit(1);

      return {
        id: created.id,
        incidentId: created.incidentId,
        actorUserId: created.actorUserId,
        actorName: actor?.name ?? null,
        eventType: created.eventType,
        message: created.message,
        metadata: created.metadata,
        createdAt: created.createdAt.toISOString(),
      };
    },
  };
}
