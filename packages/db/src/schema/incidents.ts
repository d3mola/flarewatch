import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { users, workspaces } from './auth.js';
import {
  alertEventActionEnum,
  incidentEventTypeEnum,
  incidentSeverityEnum,
  incidentStatusEnum,
} from './enums.js';
import { serviceIntegrations, services } from './services.js';

export const incidents = pgTable(
  'incidents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    serviceId: uuid('service_id')
      .notNull()
      .references(() => services.id, { onDelete: 'restrict' }),
    incidentNumber: integer('incident_number').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    status: incidentStatusEnum('status').default('triggered').notNull(),
    severity: incidentSeverityEnum('severity').default('sev3').notNull(),
    dedupKey: text('dedup_key'),
    assigneeId: uuid('assignee_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    alertCount: integer('alert_count').default(0).notNull(),
    triggeredAt: timestamp('triggered_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    acknowledgedAt: timestamp('acknowledged_at', { withTimezone: true }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('incidents_workspace_number_uidx').on(
      table.workspaceId,
      table.incidentNumber,
    ),
    uniqueIndex('incidents_open_dedup_key_uidx')
      .on(table.serviceId, table.dedupKey)
      .where(
        sql`${table.status} <> 'resolved' AND ${table.dedupKey} IS NOT NULL`,
      ),
    index('incidents_workspace_queue_idx').on(
      table.workspaceId,
      table.status,
      table.severity,
      table.triggeredAt,
    ),
    index('incidents_service_status_idx').on(table.serviceId, table.status),
  ],
);

export const alerts = pgTable(
  'alerts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    serviceId: uuid('service_id')
      .notNull()
      .references(() => services.id, { onDelete: 'restrict' }),
    integrationId: uuid('integration_id').references(
      () => serviceIntegrations.id,
      { onDelete: 'set null' },
    ),
    incidentId: uuid('incident_id')
      .notNull()
      .references(() => incidents.id, { onDelete: 'cascade' }),
    dedupKey: text('dedup_key'),
    action: alertEventActionEnum('action').default('trigger').notNull(),
    severity: incidentSeverityEnum('severity').default('sev3').notNull(),
    summary: text('summary').notNull(),
    source: text('source'),
    payload: jsonb('payload')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('alerts_payload_gin_idx').using(
      'gin',
      table.payload.op('jsonb_path_ops'),
    ),
    index('alerts_incident_received_idx').on(table.incidentId, table.receivedAt),
    index('alerts_workspace_id_idx').on(table.workspaceId),
  ],
);

export const incidentEvents = pgTable(
  'incident_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    incidentId: uuid('incident_id')
      .notNull()
      .references(() => incidents.id, { onDelete: 'cascade' }),
    actorUserId: uuid('actor_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    eventType: incidentEventTypeEnum('event_type').notNull(),
    message: text('message'),
    metadata: jsonb('metadata')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('incident_events_incident_created_idx').on(
      table.incidentId,
      table.createdAt,
    ),
    index('incident_events_workspace_id_idx').on(table.workspaceId),
  ],
);
