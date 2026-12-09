import type {
  InboundAlertPayload,
  IncidentSeverity,
  IngestAlertResponse,
} from '@flarewatch/contracts';
import {
  alerts,
  incidentEvents,
  incidents,
  serviceIntegrations,
  services,
  type Database,
} from '@flarewatch/db';
import { and, eq, isNull, ne, sql } from 'drizzle-orm';

const SEVERITY_PRIORITY: Readonly<Record<IncidentSeverity, number>> = {
  sev1: 1,
  sev2: 2,
  sev3: 3,
  sev4: 4,
};

function higherSeverity(
  current: IncidentSeverity,
  incoming: IncidentSeverity,
): IncidentSeverity {
  return SEVERITY_PRIORITY[incoming] < SEVERITY_PRIORITY[current]
    ? incoming
    : current;
}

export interface ResolvedIntegrationTarget {
  workspaceId: string;
  serviceId: string;
  integrationId: string | null;
  integrationName: string;
}

export interface IngestRepository {
  findActiveIntegrationByKeyHash: (
    keyHash: string,
  ) => Promise<ResolvedIntegrationTarget | null>;
  findServiceInWorkspace: (
    workspaceId: string,
    serviceId: string,
  ) => Promise<ResolvedIntegrationTarget | null>;
  ingestAlert: (
    target: ResolvedIntegrationTarget,
    alert: InboundAlertPayload,
  ) => Promise<IngestAlertResponse>;
}

export function createIngestRepository(db: Database): IngestRepository {
  return {
    async findActiveIntegrationByKeyHash(keyHash) {
      const [row] = await db
        .select({
          workspaceId: serviceIntegrations.workspaceId,
          serviceId: serviceIntegrations.serviceId,
          integrationId: serviceIntegrations.id,
          integrationName: serviceIntegrations.name,
        })
        .from(serviceIntegrations)
        .where(
          and(
            eq(serviceIntegrations.keyHash, keyHash),
            isNull(serviceIntegrations.revokedAt),
          ),
        )
        .limit(1);

      return row ?? null;
    },

    async findServiceInWorkspace(workspaceId, serviceId) {
      const [row] = await db
        .select({
          workspaceId: services.workspaceId,
          serviceId: services.id,
          name: services.name,
        })
        .from(services)
        .where(
          and(eq(services.workspaceId, workspaceId), eq(services.id, serviceId)),
        )
        .limit(1);

      if (!row) {
        return null;
      }

      return {
        workspaceId: row.workspaceId,
        serviceId: row.serviceId,
        integrationId: null,
        integrationName: 'Alert Simulator',
      };
    },

    async ingestAlert(target, alertInput) {
      return db.transaction(async (tx) => {
        const now = new Date();

        // Serialize per-workspace incident_number allocation & open dedup lookup
        await tx.execute(
          sql`SELECT pg_advisory_xact_lock(hashtext(${target.workspaceId}))`,
        );

        if (target.integrationId) {
          await tx
            .update(serviceIntegrations)
            .set({ lastUsedAt: now })
            .where(eq(serviceIntegrations.id, target.integrationId));
        }

        const openIncident = alertInput.dedupKey
          ? (
              await tx
                .select()
                .from(incidents)
                .where(
                  and(
                    eq(incidents.serviceId, target.serviceId),
                    eq(incidents.dedupKey, alertInput.dedupKey),
                    ne(incidents.status, 'resolved'),
                  ),
                )
                .limit(1)
            )[0]
          : undefined;

        if (alertInput.action === 'resolve') {
          if (!openIncident) {
            return {
              incidentId: null,
              incidentNumber: null,
              incidentStatus: null,
              alertId: null,
              deduplicated: false,
              outcome: 'noop' as const,
            };
          }

          const [createdAlert] = await tx
            .insert(alerts)
            .values({
              workspaceId: target.workspaceId,
              serviceId: target.serviceId,
              integrationId: target.integrationId,
              incidentId: openIncident.id,
              dedupKey: alertInput.dedupKey ?? null,
              action: 'resolve',
              severity: alertInput.severity,
              summary: alertInput.summary,
              source: alertInput.source ?? target.integrationName,
              payload: alertInput.payload,
              receivedAt: now,
            })
            .returning();

          const [updatedIncident] = await tx
            .update(incidents)
            .set({
              status: 'resolved',
              resolvedAt: now,
              alertCount: openIncident.alertCount + 1,
              updatedAt: now,
            })
            .where(eq(incidents.id, openIncident.id))
            .returning();

          await tx.insert(incidentEvents).values({
            workspaceId: target.workspaceId,
            incidentId: openIncident.id,
            actorUserId: null,
            eventType: 'status_changed',
            message: `Auto-resolved by incoming alert: ${alertInput.summary}`,
            metadata: {
              from: openIncident.status,
              to: 'resolved',
              alertId: createdAlert?.id,
              source: alertInput.source ?? target.integrationName,
            },
            createdAt: now,
          });

          return {
            incidentId: openIncident.id,
            incidentNumber:
              updatedIncident?.incidentNumber ?? openIncident.incidentNumber,
            incidentStatus: 'resolved' as const,
            alertId: createdAlert?.id ?? null,
            deduplicated: true,
            outcome: 'resolved' as const,
          };
        }

        // action === 'trigger'
        if (openIncident) {
          const nextSeverity = higherSeverity(
            openIncident.severity,
            alertInput.severity,
          );

          const [createdAlert] = await tx
            .insert(alerts)
            .values({
              workspaceId: target.workspaceId,
              serviceId: target.serviceId,
              integrationId: target.integrationId,
              incidentId: openIncident.id,
              dedupKey: alertInput.dedupKey ?? null,
              action: 'trigger',
              severity: alertInput.severity,
              summary: alertInput.summary,
              source: alertInput.source ?? target.integrationName,
              payload: alertInput.payload,
              receivedAt: now,
            })
            .returning();

          await tx
            .update(incidents)
            .set({
              alertCount: openIncident.alertCount + 1,
              severity: nextSeverity,
              updatedAt: now,
            })
            .where(eq(incidents.id, openIncident.id));

          await tx.insert(incidentEvents).values({
            workspaceId: target.workspaceId,
            incidentId: openIncident.id,
            actorUserId: null,
            eventType: 'alert_attached',
            message: `Deduplicated alert attached: ${alertInput.summary}`,
            metadata: {
              alertId: createdAlert?.id,
              dedupKey: alertInput.dedupKey,
              severity: alertInput.severity,
              source: alertInput.source ?? target.integrationName,
            },
            createdAt: now,
          });

          return {
            incidentId: openIncident.id,
            incidentNumber: openIncident.incidentNumber,
            incidentStatus: openIncident.status,
            alertId: createdAlert?.id ?? null,
            deduplicated: true,
            outcome: 'deduplicated' as const,
          };
        }

        // Create a fresh incident
        const [maxRow] = await tx
          .select({
            nextNumber: sql<number>`coalesce(max(${incidents.incidentNumber}), 0) + 1`,
          })
          .from(incidents)
          .where(eq(incidents.workspaceId, target.workspaceId));

        const incidentNumber = Number(maxRow?.nextNumber ?? 1);

        const [createdIncident] = await tx
          .insert(incidents)
          .values({
            workspaceId: target.workspaceId,
            serviceId: target.serviceId,
            incidentNumber,
            title: alertInput.summary,
            description: null,
            status: 'triggered',
            severity: alertInput.severity,
            dedupKey: alertInput.dedupKey ?? null,
            alertCount: 1,
            triggeredAt: now,
            createdAt: now,
            updatedAt: now,
          })
          .returning();

        if (!createdIncident) {
          throw new Error('Failed to create incident');
        }

        const [createdAlert] = await tx
          .insert(alerts)
          .values({
            workspaceId: target.workspaceId,
            serviceId: target.serviceId,
            integrationId: target.integrationId,
            incidentId: createdIncident.id,
            dedupKey: alertInput.dedupKey ?? null,
            action: 'trigger',
            severity: alertInput.severity,
            summary: alertInput.summary,
            source: alertInput.source ?? target.integrationName,
            payload: alertInput.payload,
            receivedAt: now,
          })
          .returning();

        await tx.insert(incidentEvents).values({
          workspaceId: target.workspaceId,
          incidentId: createdIncident.id,
          actorUserId: null,
          eventType: 'incident_created',
          message: `Incident triggered by ${alertInput.source ?? target.integrationName}`,
          metadata: {
            alertId: createdAlert?.id,
            dedupKey: alertInput.dedupKey ?? null,
            severity: alertInput.severity,
          },
          createdAt: now,
        });

        return {
          incidentId: createdIncident.id,
          incidentNumber: createdIncident.incidentNumber,
          incidentStatus: createdIncident.status,
          alertId: createdAlert?.id ?? null,
          deduplicated: false,
          outcome: 'created' as const,
        };
      });
    },
  };
}
