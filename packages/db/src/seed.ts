import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import argon2 from 'argon2';
import { and, eq } from 'drizzle-orm';
import { createDatabaseClient } from './client.js';
import {
  alerts,
  incidentEvents,
  incidents,
  serviceIntegrations,
  services,
  users,
  workspaceMembers,
  workspaces,
} from './schema/index.js';

for (const candidate of [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '../../.env'),
]) {
  if (existsSync(candidate)) {
    process.loadEnvFile(candidate);
    break;
  }
}

const DEMO_PASSWORD = 'flarewatch-demo-password';
const DEMO_CHECKOUT_WEBHOOK_KEY = 'flw_dev_checkout_0000000000000001';

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

async function seed(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to run the database seed script.');
  }

  const client = createDatabaseClient(databaseUrl);
  try {
    const healthy = await client.checkConnection();
    if (!healthy) {
      throw new Error('Could not connect to PostgreSQL.');
    }

    const { db } = client;
    const passwordHash = await argon2.hash(DEMO_PASSWORD, {
      type: argon2.argon2id,
    });

    // 1. Seed demo workspace
    let [workspace] = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.slug, 'acme'));

    if (!workspace) {
      [workspace] = await db
        .insert(workspaces)
        .values({
          name: 'Acme Engineering',
          slug: 'acme',
        })
        .returning();
    }

    if (!workspace) {
      throw new Error('Failed to create demo workspace.');
    }

    // 2. Seed users & memberships across RBAC tiers
    const demoUsers = [
      {
        email: 'alex@acme.dev',
        name: 'Alex Rivera',
        role: 'owner' as const,
      },
      {
        email: 'morgan@acme.dev',
        name: 'Morgan Lee',
        role: 'admin' as const,
      },
      {
        email: 'sam@acme.dev',
        name: 'Sam Patel',
        role: 'responder' as const,
      },
      {
        email: 'jordan@acme.dev',
        name: 'Jordan Kim',
        role: 'viewer' as const,
      },
    ];

    const userIds = new Map<string, string>();
    for (const demoUser of demoUsers) {
      let [user] = await db
        .select()
        .from(users)
        .where(eq(users.email, demoUser.email));

      if (!user) {
        [user] = await db
          .insert(users)
          .values({
            email: demoUser.email,
            name: demoUser.name,
            passwordHash,
          })
          .returning();
      }

      if (!user) {
        throw new Error(`Failed to seed user ${demoUser.email}`);
      }

      userIds.set(demoUser.email, user.id);

      await db
        .insert(workspaceMembers)
        .values({
          workspaceId: workspace.id,
          userId: user.id,
          role: demoUser.role,
        })
        .onConflictDoNothing();
    }

    // 3. Seed monitored services
    const demoServices = [
      {
        slug: 'checkout-api',
        name: 'Checkout API',
        description:
          'Order processing, tax calculation, and payment gateway confirmation.',
      },
      {
        slug: 'auth-gateway',
        name: 'Auth Gateway',
        description:
          'Edge token verification, SSO callbacks, and session routing.',
      },
      {
        slug: 'search-indexer',
        name: 'Search Indexer',
        description:
          'Real-time catalog ingestion and search cluster sync workers.',
      },
    ];

    const serviceIds = new Map<string, string>();
    for (const svc of demoServices) {
      let [existing] = await db
        .select()
        .from(services)
        .where(
          and(
            eq(services.workspaceId, workspace.id),
            eq(services.slug, svc.slug),
          ),
        );

      if (!existing) {
        [existing] = await db
          .insert(services)
          .values({
            workspaceId: workspace.id,
            name: svc.name,
            slug: svc.slug,
            description: svc.description,
          })
          .returning();
      }

      if (!existing) {
        throw new Error(`Failed to seed service ${svc.slug}`);
      }

      serviceIds.set(svc.slug, existing.id);
    }

    const checkoutId = serviceIds.get('checkout-api')!;
    const authId = serviceIds.get('auth-gateway')!;
    const alexId = userIds.get('alex@acme.dev')!;
    const samId = userIds.get('sam@acme.dev')!;

    // 4. Seed default webhook integration key for Checkout API
    const checkoutKeyHash = sha256Hex(DEMO_CHECKOUT_WEBHOOK_KEY);
    let [checkoutIntegration] = await db
      .select()
      .from(serviceIntegrations)
      .where(eq(serviceIntegrations.keyHash, checkoutKeyHash));

    if (!checkoutIntegration) {
      [checkoutIntegration] = await db
        .insert(serviceIntegrations)
        .values({
          workspaceId: workspace.id,
          serviceId: checkoutId,
          name: 'Prometheus Alertmanager',
          keyPrefix: DEMO_CHECKOUT_WEBHOOK_KEY.slice(0, 16),
          keyHash: checkoutKeyHash,
        })
        .returning();
    }

    // 5. Seed initial incidents only if workspace currently has none
    const existingIncidents = await db
      .select({ id: incidents.id })
      .from(incidents)
      .where(eq(incidents.workspaceId, workspace.id))
      .limit(1);

    if (existingIncidents.length === 0) {
      const now = Date.now();
      const twentyMinsAgo = new Date(now - 20 * 60_000);
      const fifteenMinsAgo = new Date(now - 15 * 60_000);
      const threeHoursAgo = new Date(now - 180 * 60_000);
      const twoHoursAgo = new Date(now - 120 * 60_000);

      // Active SEV1 incident
      const [inc1] = await db
        .insert(incidents)
        .values({
          workspaceId: workspace.id,
          serviceId: checkoutId,
          incidentNumber: 1,
          title: 'Elevated 5xx error rate on Checkout API (us-east-1)',
          description:
            'Payment confirmation requests returning HTTP 502 above 8% threshold across us-east-1 pods.',
          status: 'investigating',
          severity: 'sev1',
          dedupKey: 'checkout-api-5xx-us-east-1',
          assigneeId: samId,
          alertCount: 2,
          triggeredAt: twentyMinsAgo,
          acknowledgedAt: fifteenMinsAgo,
          createdAt: twentyMinsAgo,
          updatedAt: fifteenMinsAgo,
        })
        .returning();

      if (inc1) {
        await db.insert(alerts).values([
          {
            workspaceId: workspace.id,
            serviceId: checkoutId,
            integrationId: checkoutIntegration?.id ?? null,
            incidentId: inc1.id,
            dedupKey: 'checkout-api-5xx-us-east-1',
            action: 'trigger',
            severity: 'sev1',
            summary: 'HTTP 5xx rate exceeded 8% on /v2/checkout/confirm',
            source: 'prometheus-us-east-1',
            payload: {
              region: 'us-east-1',
              errorRatePct: 9.4,
              endpoint: '/v2/checkout/confirm',
              podCountAffected: 6,
            },
            receivedAt: twentyMinsAgo,
          },
          {
            workspaceId: workspace.id,
            serviceId: checkoutId,
            integrationId: checkoutIntegration?.id ?? null,
            incidentId: inc1.id,
            dedupKey: 'checkout-api-5xx-us-east-1',
            action: 'trigger',
            severity: 'sev1',
            summary: 'HTTP 5xx rate sustained at 11.2% on /v2/checkout/confirm',
            source: 'prometheus-us-east-1',
            payload: {
              region: 'us-east-1',
              errorRatePct: 11.2,
              endpoint: '/v2/checkout/confirm',
              upstreamTimeoutMs: 5000,
            },
            receivedAt: new Date(now - 17 * 60_000),
          },
        ]);

        await db.insert(incidentEvents).values([
          {
            workspaceId: workspace.id,
            incidentId: inc1.id,
            actorUserId: null,
            eventType: 'incident_created',
            message: 'Incident triggered by Prometheus Alertmanager',
            metadata: { source: 'prometheus-us-east-1' },
            createdAt: twentyMinsAgo,
          },
          {
            workspaceId: workspace.id,
            incidentId: inc1.id,
            actorUserId: samId,
            eventType: 'status_changed',
            message:
              'Acknowledged and inspecting upstream payment processor latency.',
            metadata: { from: 'triggered', to: 'investigating' },
            createdAt: fifteenMinsAgo,
          },
          {
            workspaceId: workspace.id,
            incidentId: inc1.id,
            actorUserId: samId,
            eventType: 'note_added',
            message:
              'Database pool utilization is nominal (42%). Errors correlate with upstream TLS resets on EU failover route.',
            metadata: {},
            createdAt: new Date(now - 10 * 60_000),
          },
        ]);
      }

      // Resolved SEV2 incident
      const [inc2] = await db
        .insert(incidents)
        .values({
          workspaceId: workspace.id,
          serviceId: authId,
          incidentNumber: 2,
          title: 'JWKS cache refresh timeouts on Auth Gateway',
          description:
            'Elevated p99 latency on token validation during edge key rotation.',
          status: 'resolved',
          severity: 'sev2',
          dedupKey: 'auth-gateway-jwks-p99',
          assigneeId: alexId,
          alertCount: 1,
          triggeredAt: threeHoursAgo,
          acknowledgedAt: new Date(now - 172 * 60_000),
          resolvedAt: twoHoursAgo,
          createdAt: threeHoursAgo,
          updatedAt: twoHoursAgo,
        })
        .returning();

      if (inc2) {
        await db.insert(alerts).values({
          workspaceId: workspace.id,
          serviceId: authId,
          integrationId: null,
          incidentId: inc2.id,
          dedupKey: 'auth-gateway-jwks-p99',
          action: 'trigger',
          severity: 'sev2',
          summary: 'Auth Gateway p99 latency exceeded 1200ms',
          source: 'datadog-edge',
          payload: {
            p99Ms: 1480,
            region: 'eu-west-1',
            cacheHitRate: 0.61,
          },
          receivedAt: threeHoursAgo,
        });

        await db.insert(incidentEvents).values([
          {
            workspaceId: workspace.id,
            incidentId: inc2.id,
            actorUserId: null,
            eventType: 'incident_created',
            message: 'Incident triggered by Datadog Edge monitor',
            metadata: { source: 'datadog-edge' },
            createdAt: threeHoursAgo,
          },
          {
            workspaceId: workspace.id,
            incidentId: inc2.id,
            actorUserId: alexId,
            eventType: 'status_changed',
            message:
              'Increased JWKS stale-while-revalidate window to 10m; latency recovered.',
            metadata: { from: 'mitigated', to: 'resolved' },
            createdAt: twoHoursAgo,
          },
        ]);
      }
    }

    console.log('Seeded Flarewatch Acme Engineering workspace.');
    console.log(`  Owner:     alex@acme.dev / ${DEMO_PASSWORD}`);
    console.log(`  Admin:     morgan@acme.dev / ${DEMO_PASSWORD}`);
    console.log(`  Responder: sam@acme.dev / ${DEMO_PASSWORD}`);
    console.log(`  Viewer:    jordan@acme.dev / ${DEMO_PASSWORD}`);
    console.log(`  Checkout webhook key: ${DEMO_CHECKOUT_WEBHOOK_KEY}`);
  } finally {
    await client.close();
  }
}

seed().catch((error: unknown) => {
  console.error('Seed script failed:', error);
  process.exitCode = 1;
});
