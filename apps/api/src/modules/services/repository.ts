import type { ServiceIntegration, ServiceSummary } from '@flarewatch/contracts';
import {
  incidents,
  serviceIntegrations,
  services,
  type Database,
} from '@flarewatch/db';
import { and, asc, desc, eq, isNull, ne, sql } from 'drizzle-orm';

export interface ServicesRepository {
  listByWorkspace: (workspaceId: string) => Promise<ServiceSummary[]>;
  findById: (
    workspaceId: string,
    serviceId: string,
  ) => Promise<ServiceSummary | null>;
  slugExists: (
    workspaceId: string,
    slug: string,
    excludeServiceId?: string,
  ) => Promise<boolean>;
  create: (input: {
    workspaceId: string;
    name: string;
    slug: string;
    description?: string;
  }) => Promise<ServiceSummary>;
  update: (input: {
    workspaceId: string;
    serviceId: string;
    name?: string;
    slug?: string;
    description?: string | null;
  }) => Promise<ServiceSummary | null>;
  delete: (workspaceId: string, serviceId: string) => Promise<boolean>;
  listIntegrations: (
    workspaceId: string,
    serviceId: string,
  ) => Promise<ServiceIntegration[]>;
  createIntegration: (input: {
    workspaceId: string;
    serviceId: string;
    name: string;
    keyPrefix: string;
    keyHash: string;
  }) => Promise<ServiceIntegration>;
  revokeIntegration: (
    workspaceId: string,
    serviceId: string,
    integrationId: string,
  ) => Promise<boolean>;
}

function mapIntegration(
  row: typeof serviceIntegrations.$inferSelect,
): ServiceIntegration {
  return {
    id: row.id,
    serviceId: row.serviceId,
    name: row.name,
    keyPrefix: row.keyPrefix,
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function createServicesRepository(db: Database): ServicesRepository {
  async function findSummaryById(
    workspaceId: string,
    serviceId: string,
  ): Promise<ServiceSummary | null> {
    const [row] = await db
      .select({
        id: services.id,
        workspaceId: services.workspaceId,
        name: services.name,
        slug: services.slug,
        description: services.description,
        createdAt: services.createdAt,
        updatedAt: services.updatedAt,
        openIncidentCount: sql<number>`(
          SELECT count(*)::int FROM ${incidents}
          WHERE ${incidents.serviceId} = ${services.id}
            AND ${incidents.status} <> 'resolved'
        )`,
        integrationCount: sql<number>`(
          SELECT count(*)::int FROM ${serviceIntegrations}
          WHERE ${serviceIntegrations.serviceId} = ${services.id}
            AND ${serviceIntegrations.revokedAt} IS NULL
        )`,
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
      id: row.id,
      workspaceId: row.workspaceId,
      name: row.name,
      slug: row.slug,
      description: row.description,
      openIncidentCount: row.openIncidentCount,
      integrationCount: row.integrationCount,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  return {
    async listByWorkspace(workspaceId) {
      const rows = await db
        .select({
          id: services.id,
          workspaceId: services.workspaceId,
          name: services.name,
          slug: services.slug,
          description: services.description,
          createdAt: services.createdAt,
          updatedAt: services.updatedAt,
          openIncidentCount: sql<number>`(
            SELECT count(*)::int FROM ${incidents}
            WHERE ${incidents.serviceId} = ${services.id}
              AND ${incidents.status} <> 'resolved'
          )`,
          integrationCount: sql<number>`(
            SELECT count(*)::int FROM ${serviceIntegrations}
            WHERE ${serviceIntegrations.serviceId} = ${services.id}
              AND ${serviceIntegrations.revokedAt} IS NULL
          )`,
        })
        .from(services)
        .where(eq(services.workspaceId, workspaceId))
        .orderBy(asc(services.name));

      return rows.map((row) => ({
        id: row.id,
        workspaceId: row.workspaceId,
        name: row.name,
        slug: row.slug,
        description: row.description,
        openIncidentCount: row.openIncidentCount,
        integrationCount: row.integrationCount,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      }));
    },

    findById: findSummaryById,

    async slugExists(workspaceId, slug, excludeServiceId) {
      const conditions = [
        eq(services.workspaceId, workspaceId),
        eq(services.slug, slug),
      ];
      if (excludeServiceId) {
        conditions.push(ne(services.id, excludeServiceId));
      }
      const [row] = await db
        .select({ id: services.id })
        .from(services)
        .where(and(...conditions))
        .limit(1);
      return Boolean(row);
    },

    async create(input) {
      const [created] = await db
        .insert(services)
        .values({
          workspaceId: input.workspaceId,
          name: input.name,
          slug: input.slug,
          description: input.description ?? null,
        })
        .returning();

      if (!created) {
        throw new Error('Failed to create service');
      }

      return {
        id: created.id,
        workspaceId: created.workspaceId,
        name: created.name,
        slug: created.slug,
        description: created.description,
        openIncidentCount: 0,
        integrationCount: 0,
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
      };
    },

    async update(input) {
      const updates: Partial<typeof services.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (input.name !== undefined) {
        updates.name = input.name;
      }
      if (input.slug !== undefined) {
        updates.slug = input.slug;
      }
      if (input.description !== undefined) {
        updates.description = input.description;
      }

      const [updated] = await db
        .update(services)
        .set(updates)
        .where(
          and(
            eq(services.workspaceId, input.workspaceId),
            eq(services.id, input.serviceId),
          ),
        )
        .returning({ id: services.id });

      if (!updated) {
        return null;
      }

      return findSummaryById(input.workspaceId, input.serviceId);
    },

    async delete(workspaceId, serviceId) {
      const deleted = await db
        .delete(services)
        .where(
          and(eq(services.workspaceId, workspaceId), eq(services.id, serviceId)),
        )
        .returning({ id: services.id });

      return deleted.length > 0;
    },

    async listIntegrations(workspaceId, serviceId) {
      const rows = await db
        .select()
        .from(serviceIntegrations)
        .where(
          and(
            eq(serviceIntegrations.workspaceId, workspaceId),
            eq(serviceIntegrations.serviceId, serviceId),
          ),
        )
        .orderBy(desc(serviceIntegrations.createdAt));

      return rows.map(mapIntegration);
    },

    async createIntegration(input) {
      const [created] = await db
        .insert(serviceIntegrations)
        .values({
          workspaceId: input.workspaceId,
          serviceId: input.serviceId,
          name: input.name,
          keyPrefix: input.keyPrefix,
          keyHash: input.keyHash,
        })
        .returning();

      if (!created) {
        throw new Error('Failed to create integration key');
      }

      return mapIntegration(created);
    },

    async revokeIntegration(workspaceId, serviceId, integrationId) {
      const updated = await db
        .update(serviceIntegrations)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(serviceIntegrations.id, integrationId),
            eq(serviceIntegrations.workspaceId, workspaceId),
            eq(serviceIntegrations.serviceId, serviceId),
            isNull(serviceIntegrations.revokedAt),
          ),
        )
        .returning({ id: serviceIntegrations.id });

      return updated.length > 0;
    },
  };
}
