import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import {
  createDatabaseClient,
  serviceIntegrations,
  sessions,
  users,
  workspaceMembers,
  workspaces,
} from '@flarewatch/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { hashPassword, sha256Hex } from '../lib/crypto.js';
import { loadEnv } from '../lib/env.js';

for (const candidate of [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '../../.env'),
]) {
  if (existsSync(candidate)) {
    process.loadEnvFile(candidate);
    break;
  }
}

const databaseUrl = process.env.DATABASE_URL;
const describeWithDb = databaseUrl ? describe : describe.skip;

function extractCookies(
  setCookieHeader: string | string[] | undefined,
): string {
  if (!setCookieHeader) {
    return '';
  }
  const list = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : [setCookieHeader];
  return list.map((cookie) => cookie.split(';')[0]).join('; ');
}

function getCookieValue(cookieHeader: string, name: string): string | null {
  const match = cookieHeader
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return match ? match.slice(name.length + 1) : null;
}

describeWithDb('Phase 1 Core Incident Engine (PostgreSQL integration)', () => {
  const createdWorkspaceIds: string[] = [];
  const createdUserEmails: string[] = [];
  let dbClient: ReturnType<typeof createDatabaseClient>;
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    dbClient = createDatabaseClient(databaseUrl!);
    const env = loadEnv({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      DATABASE_URL: databaseUrl,
    });
    app = await buildApp({ env, dbClient });
  });

  afterAll(async () => {
    for (const workspaceId of createdWorkspaceIds) {
      await dbClient.db
        .delete(workspaces)
        .where(eq(workspaces.id, workspaceId));
    }
    for (const email of createdUserEmails) {
      await dbClient.db.delete(users).where(eq(users.email, email));
    }
    await app.close();
    await dbClient.close();
  });

  it('enforces auth security: Argon2id passwords, hashed sessions, signin, and logout revocation', async () => {
    const suffix = randomUUID().slice(0, 8);
    const email = `auth-${suffix}@flarewatch.test`;
    const password = 'strong-password-123';
    createdUserEmails.push(email);

    const signupRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      payload: {
        email,
        name: 'Auth Tester',
        password,
        workspaceName: `Auth Org ${suffix}`,
      },
    });
    expect(signupRes.statusCode).toBe(201);
    const signupBody = signupRes.json();
    createdWorkspaceIds.push(signupBody.activeWorkspace.workspaceId);

    const cookieHeader = extractCookies(signupRes.headers['set-cookie']);
    const rawSessionToken = getCookieValue(cookieHeader, 'flarewatch_session');
    expect(rawSessionToken).toBeTruthy();

    // Verify password is Argon2id hashed and session token is SHA-256 hashed in Postgres
    const [storedUser] = await dbClient.db
      .select()
      .from(users)
      .where(eq(users.email, email));
    expect(storedUser?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(storedUser?.passwordHash).not.toContain(password);

    const [storedSession] = await dbClient.db
      .select()
      .from(sessions)
      .where(eq(sessions.userId, storedUser!.id));
    expect(storedSession?.tokenHash).toBe(sha256Hex(rawSessionToken!));
    expect(storedSession?.tokenHash).not.toBe(rawSessionToken);

    // Duplicate email rejected with 409
    const dupRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      payload: {
        email,
        name: 'Duplicate User',
        password,
      },
    });
    expect(dupRes.statusCode).toBe(409);

    // Wrong password rejected with 401
    const badLogin = await app.inject({
      method: 'POST',
      url: '/v1/auth/signin',
      payload: { email, password: 'wrong-password' },
    });
    expect(badLogin.statusCode).toBe(401);

    // Sign out revokes session immediately
    const signOutRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/signout',
      headers: { cookie: cookieHeader },
    });
    expect(signOutRes.statusCode).toBe(204);

    const afterSignOutMe = await app.inject({
      method: 'GET',
      url: '/v1/auth/me',
      headers: { cookie: cookieHeader },
    });
    expect(afterSignOutMe.statusCode).toBe(401);

    // Sign back in succeeds
    const signInRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/signin',
      payload: { email, password },
    });
    expect(signInRes.statusCode).toBe(200);
    const freshCookies = extractCookies(signInRes.headers['set-cookie']);

    const meRes = await app.inject({
      method: 'GET',
      url: '/v1/auth/me',
      headers: { cookie: freshCookies },
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json().user.email).toBe(email);
  });

  it('enforces multi-tenant isolation and workspace switching', async () => {
    const suffix = randomUUID().slice(0, 8);
    const emailA = `tenant-a-${suffix}@flarewatch.test`;
    const emailB = `tenant-b-${suffix}@flarewatch.test`;
    createdUserEmails.push(emailA, emailB);

    const signupA = await app.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      payload: {
        email: emailA,
        name: 'Tenant A Owner',
        password: 'tenant-password-1',
        workspaceName: `Tenant A ${suffix}`,
      },
    });
    const workspaceA = signupA.json().activeWorkspace.workspaceId as string;
    createdWorkspaceIds.push(workspaceA);
    const cookiesA = extractCookies(signupA.headers['set-cookie']);

    const signupB = await app.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      payload: {
        email: emailB,
        name: 'Tenant B Owner',
        password: 'tenant-password-2',
        workspaceName: `Tenant B ${suffix}`,
      },
    });
    const workspaceB = signupB.json().activeWorkspace.workspaceId as string;
    createdWorkspaceIds.push(workspaceB);
    const cookiesB = extractCookies(signupB.headers['set-cookie']);

    // Tenant A creates a service and an incident
    const svcA = (
      await app.inject({
        method: 'POST',
        url: '/v1/services',
        headers: { cookie: cookiesA },
        payload: { name: 'Orders API' },
      })
    ).json();

    const incA = (
      await app.inject({
        method: 'POST',
        url: '/v1/incidents',
        headers: { cookie: cookiesA },
        payload: {
          serviceId: svcA.id,
          title: 'Orders API timeout',
          severity: 'sev2',
        },
      })
    ).json();

    // Tenant B cannot see Tenant A's services or incidents
    const listB = await app.inject({
      method: 'GET',
      url: '/v1/incidents',
      headers: { cookie: cookiesB },
    });
    expect(listB.json().total).toBe(0);

    const crossServiceGet = await app.inject({
      method: 'GET',
      url: `/v1/services/${svcA.id}`,
      headers: { cookie: cookiesB },
    });
    expect(crossServiceGet.statusCode).toBe(404);

    const crossIncidentGet = await app.inject({
      method: 'GET',
      url: `/v1/incidents/${incA.id}`,
      headers: { cookie: cookiesB },
    });
    expect(crossIncidentGet.statusCode).toBe(404);

    // Tenant B cannot switch into Tenant A's workspace
    const badSwitch = await app.inject({
      method: 'POST',
      url: `/v1/workspaces/${workspaceA}/switch`,
      headers: { cookie: cookiesB },
    });
    expect(badSwitch.statusCode).toBe(404);

    // Tenant A creates a second workspace and switches to it
    const createWs2 = await app.inject({
      method: 'POST',
      url: '/v1/workspaces',
      headers: { cookie: cookiesA },
      payload: { name: `Tenant A Secondary ${suffix}` },
    });
    expect(createWs2.statusCode).toBe(201);
    const ws2Id = createWs2.json().workspaceId as string;
    createdWorkspaceIds.push(ws2Id);

    const meWs2 = await app.inject({
      method: 'GET',
      url: '/v1/auth/me',
      headers: {
        cookie: cookiesA,
        'x-workspace-id': ws2Id,
      },
    });
    expect(meWs2.statusCode).toBe(200);
    expect(meWs2.json().activeWorkspace.workspaceId).toBe(ws2Id);
    expect(meWs2.json().workspaces).toHaveLength(2);
  });

  it('enforces owner/admin/responder/viewer RBAC rules across endpoints', async () => {
    const suffix = randomUUID().slice(0, 8);
    const ownerEmail = `rbac-owner-${suffix}@flarewatch.test`;
    const adminEmail = `rbac-admin-${suffix}@flarewatch.test`;
    const responderEmail = `rbac-responder-${suffix}@flarewatch.test`;
    const viewerEmail = `rbac-viewer-${suffix}@flarewatch.test`;
    createdUserEmails.push(
      ownerEmail,
      adminEmail,
      responderEmail,
      viewerEmail,
    );

    const ownerSignup = await app.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      payload: {
        email: ownerEmail,
        name: 'RBAC Owner',
        password: 'rbac-password-1',
        workspaceName: `RBAC Org ${suffix}`,
      },
    });
    const workspaceId = ownerSignup.json().activeWorkspace.workspaceId as string;
    createdWorkspaceIds.push(workspaceId);
    const ownerCookies = extractCookies(ownerSignup.headers['set-cookie']);

    // Create admin, responder, viewer users directly in workspace
    const pwHash = await hashPassword('rbac-password-1');
    const signInAsRole = async (
      email: string,
      name: string,
      role: 'admin' | 'responder' | 'viewer',
    ): Promise<{ userId: string; cookies: string }> => {
      const [u] = await dbClient.db
        .insert(users)
        .values({ email, name, passwordHash: pwHash })
        .returning();
      await dbClient.db.insert(workspaceMembers).values({
        workspaceId,
        userId: u!.id,
        role,
      });
      const res = await app.inject({
        method: 'POST',
        url: '/v1/auth/signin',
        payload: { email, password: 'rbac-password-1' },
      });
      expect(res.statusCode).toBe(200);
      return {
        userId: u!.id,
        cookies: extractCookies(res.headers['set-cookie']),
      };
    };

    const admin = await signInAsRole(adminEmail, 'RBAC Admin', 'admin');
    const responder = await signInAsRole(
      responderEmail,
      'RBAC Responder',
      'responder',
    );
    const viewer = await signInAsRole(viewerEmail, 'RBAC Viewer', 'viewer');

    // Admin can create & update a service and generate keys
    const createSvc = await app.inject({
      method: 'POST',
      url: '/v1/services',
      headers: { cookie: admin.cookies },
      payload: { name: 'Gateway Edge' },
    });
    expect(createSvc.statusCode).toBe(201);
    const svc = createSvc.json();

    // Responder CANNOT create a service or integration key (403)
    const respCreateSvc = await app.inject({
      method: 'POST',
      url: '/v1/services',
      headers: { cookie: responder.cookies },
      payload: { name: 'Unauthorized Svc' },
    });
    expect(respCreateSvc.statusCode).toBe(403);

    const respCreateKey = await app.inject({
      method: 'POST',
      url: `/v1/services/${svc.id}/integrations`,
      headers: { cookie: responder.cookies },
      payload: { name: 'Blocked Key' },
    });
    expect(respCreateKey.statusCode).toBe(403);

    // Responder CAN declare an incident and fire the simulator
    const respIncident = await app.inject({
      method: 'POST',
      url: '/v1/incidents',
      headers: { cookie: responder.cookies },
      payload: {
        serviceId: svc.id,
        title: 'Edge latency spike',
        severity: 'sev2',
      },
    });
    expect(respIncident.statusCode).toBe(201);
    const incident = respIncident.json();

    const respSim = await app.inject({
      method: 'POST',
      url: '/v1/simulator/fire',
      headers: { cookie: responder.cookies },
      payload: {
        serviceId: svc.id,
        count: 2,
        alert: {
          summary: 'Simulated alert',
          severity: 'sev3',
          dedupKey: `sim-${suffix}`,
        },
      },
    });
    expect(respSim.statusCode).toBe(200);
    expect(respSim.json().results).toHaveLength(2);
    expect(respSim.json().results[0].outcome).toBe('created');
    expect(respSim.json().results[1].outcome).toBe('deduplicated');

    // Viewer CAN read services, incidents, and workspace members
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/v1/services',
          headers: { cookie: viewer.cookies },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/incidents/${incident.id}`,
          headers: { cookie: viewer.cookies },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/v1/workspaces/members',
          headers: { cookie: viewer.cookies },
        })
      ).statusCode,
    ).toBe(200);

    // Viewer CANNOT declare, transition, update, note incidents, or run simulator (403)
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/incidents',
          headers: { cookie: viewer.cookies },
          payload: { serviceId: svc.id, title: 'Blocked' },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/incidents/${incident.id}/transition`,
          headers: { cookie: viewer.cookies },
          payload: { status: 'acknowledged' },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/v1/incidents/${incident.id}`,
          headers: { cookie: viewer.cookies },
          payload: { severity: 'sev1' },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/incidents/${incident.id}/notes`,
          headers: { cookie: viewer.cookies },
          payload: { message: 'Should be blocked' },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/simulator/fire',
          headers: { cookie: viewer.cookies },
          payload: { serviceId: svc.id, alert: { summary: 'Blocked' } },
        })
      ).statusCode,
    ).toBe(403);

    // Deleting a service with incidents returns 409 CONFLICT
    const deleteInUse = await app.inject({
      method: 'DELETE',
      url: `/v1/services/${svc.id}`,
      headers: { cookie: ownerCookies },
    });
    expect(deleteInUse.statusCode).toBe(409);

    // Creating, updating, and deleting an unused service succeeds
    const tempSvc = (
      await app.inject({
        method: 'POST',
        url: '/v1/services',
        headers: { cookie: ownerCookies },
        payload: { name: 'Temp Worker' },
      })
    ).json();
    const patchSvc = await app.inject({
      method: 'PATCH',
      url: `/v1/services/${tempSvc.id}`,
      headers: { cookie: ownerCookies },
      payload: { name: 'Temp Worker Renamed', description: 'Updated desc' },
    });
    expect(patchSvc.statusCode).toBe(200);
    expect(patchSvc.json().name).toBe('Temp Worker Renamed');
    const delTemp = await app.inject({
      method: 'DELETE',
      url: `/v1/services/${tempSvc.id}`,
      headers: { cookie: ownerCookies },
    });
    expect(delTemp.statusCode).toBe(204);
  });

  it('handles concurrent alert dedup, severity escalation, lifecycle/timestamps, sorting, and key revocation', async () => {
    const suffix = randomUUID().slice(0, 8);
    const email = `engine-${suffix}@flarewatch.test`;
    createdUserEmails.push(email);

    const signupRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      payload: {
        email,
        name: 'Incident Commander',
        password: 'super-secure-password',
        workspaceName: `Engine Ops ${suffix}`,
      },
    });
    expect(signupRes.statusCode).toBe(201);
    const signupBody = signupRes.json();
    createdWorkspaceIds.push(signupBody.activeWorkspace.workspaceId);
    const cookieHeader = extractCookies(signupRes.headers['set-cookie']);

    // Create service + integration key
    const service = (
      await app.inject({
        method: 'POST',
        url: '/v1/services',
        headers: { cookie: cookieHeader },
        payload: {
          name: 'Payments Core',
          description: 'Card authorizations and settlements',
        },
      })
    ).json();

    const integrationRes = await app.inject({
      method: 'POST',
      url: `/v1/services/${service.id}/integrations`,
      headers: { cookie: cookieHeader },
      payload: { name: 'Alertmanager Prod' },
    });
    expect(integrationRes.statusCode).toBe(201);
    const { rawKey, integration } = integrationRes.json();
    expect(rawKey).toMatch(/^flw_live_/);

    // Ensure key is hashed in DB, not stored raw
    const [storedKey] = await dbClient.db
      .select()
      .from(serviceIntegrations)
      .where(eq(serviceIntegrations.id, integration.id));
    expect(storedKey?.keyHash).toBe(sha256Hex(rawKey));
    expect(storedKey?.keyHash).not.toBe(rawKey);

    // Concurrent burst of 6 alerts with same dedupKey -> atomic grouping
    const dedupKey = `payments-5xx-${suffix}`;
    const burstResponses = await Promise.all(
      Array.from({ length: 6 }, (_, idx) =>
        app.inject({
          method: 'POST',
          url: `/v1/ingest/${rawKey}`,
          payload: {
            summary: `Checkout 5xx burst #${idx + 1}`,
            severity: idx === 4 ? 'sev1' : 'sev3',
            dedupKey,
            source: 'prometheus',
            payload: { region: 'us-east-1', attempt: idx + 1 },
          },
        }),
      ),
    );

    const bodies = burstResponses.map((r) => r.json());
    const uniqueIncidentIds = new Set(bodies.map((b) => b.incidentId));
    expect(uniqueIncidentIds.size).toBe(1);
    expect(bodies.filter((b) => b.outcome === 'created')).toHaveLength(1);
    expect(bodies.filter((b) => b.outcome === 'deduplicated')).toHaveLength(5);

    const incidentId = bodies[0].incidentId as string;

    // Inspect war room detail: 6 alerts, severity escalated to sev1
    const detail = (
      await app.inject({
        method: 'GET',
        url: `/v1/incidents/${incidentId}`,
        headers: { cookie: cookieHeader },
      })
    ).json();
    expect(detail.incident.alertCount).toBe(6);
    expect(detail.incident.severity).toBe('sev1');
    expect(detail.alerts).toHaveLength(6);

    // Verify lastUsedAt updated on integration key
    const svcDetail = (
      await app.inject({
        method: 'GET',
        url: `/v1/services/${service.id}`,
        headers: { cookie: cookieHeader },
      })
    ).json();
    expect(svcDetail.integrations[0].lastUsedAt).not.toBeNull();

    // Invalid state transition rejected (triggered -> mitigated not allowed)
    const badTransition = await app.inject({
      method: 'POST',
      url: `/v1/incidents/${incidentId}/transition`,
      headers: { cookie: cookieHeader },
      payload: { status: 'mitigated' },
    });
    expect(badTransition.statusCode).toBe(409);
    expect(badTransition.json().error.code).toBe('INVALID_STATE_TRANSITION');

    // Valid transition sets acknowledgedAt
    const ackRes = await app.inject({
      method: 'POST',
      url: `/v1/incidents/${incidentId}/transition`,
      headers: { cookie: cookieHeader },
      payload: { status: 'acknowledged', message: 'On it, checking metrics.' },
    });
    expect(ackRes.statusCode).toBe(200);
    const ackedAt = ackRes.json().acknowledgedAt;
    expect(ackedAt).not.toBeNull();

    // Update severity and assignee (and reject unknown user)
    const badAssignee = await app.inject({
      method: 'PATCH',
      url: `/v1/incidents/${incidentId}`,
      headers: { cookie: cookieHeader },
      payload: { assigneeId: randomUUID() },
    });
    expect(badAssignee.statusCode).toBe(400);

    const metaUpdate = await app.inject({
      method: 'PATCH',
      url: `/v1/incidents/${incidentId}`,
      headers: { cookie: cookieHeader },
      payload: {
        severity: 'sev2',
        assigneeId: signupBody.user.id,
      },
    });
    expect(metaUpdate.statusCode).toBe(200);
    expect(metaUpdate.json().severity).toBe('sev2');
    expect(metaUpdate.json().assigneeId).toBe(signupBody.user.id);

    // Responder note appended
    const noteRes = await app.inject({
      method: 'POST',
      url: `/v1/incidents/${incidentId}/notes`,
      headers: { cookie: cookieHeader },
      payload: { message: 'Rolling back canary release v2.14.3.' },
    });
    expect(noteRes.statusCode).toBe(201);
    expect(noteRes.json().eventType).toBe('note_added');

    // Resolve via webhook sets resolvedAt; second resolve is noop
    const resolveWebhook = await app.inject({
      method: 'POST',
      url: `/v1/ingest/${rawKey}`,
      payload: {
        action: 'resolve',
        summary: 'Error rate returned to baseline',
        dedupKey,
      },
    });
    expect(resolveWebhook.statusCode).toBe(200);
    expect(resolveWebhook.json().outcome).toBe('resolved');

    const noopResolve = await app.inject({
      method: 'POST',
      url: `/v1/ingest/${rawKey}`,
      payload: {
        action: 'resolve',
        summary: 'Already resolved',
        dedupKey,
      },
    });
    expect(noopResolve.statusCode).toBe(200);
    expect(noopResolve.json().outcome).toBe('noop');

    // Trigger same dedupKey after resolution -> opens fresh INC-2
    const reopenWebhook = await app.inject({
      method: 'POST',
      url: `/v1/ingest/${rawKey}`,
      payload: {
        action: 'trigger',
        summary: 'Checkout 5xx recurred after deploy',
        severity: 'sev1',
        dedupKey,
      },
    });
    expect(reopenWebhook.statusCode).toBe(201);
    expect(reopenWebhook.json().outcome).toBe('created');
    expect(reopenWebhook.json().incidentId).not.toBe(incidentId);
    expect(reopenWebhook.json().incidentNumber).toBe(2);

    // Attempting to reopen INC-1 while INC-2 holds the same open dedupKey returns 409 CONFLICT
    const conflictingReopen = await app.inject({
      method: 'POST',
      url: `/v1/incidents/${incidentId}/transition`,
      headers: { cookie: cookieHeader },
      payload: { status: 'investigating' },
    });
    expect(conflictingReopen.statusCode).toBe(409);
    expect(conflictingReopen.json().error.code).toBe('CONFLICT');

    // Resolve INC-2, then reopening INC-1 succeeds and clears resolvedAt while preserving acknowledgedAt
    const inc2Id = reopenWebhook.json().incidentId as string;
    await app.inject({
      method: 'POST',
      url: `/v1/incidents/${inc2Id}/transition`,
      headers: { cookie: cookieHeader },
      payload: { status: 'resolved' },
    });

    const reopenInc1 = await app.inject({
      method: 'POST',
      url: `/v1/incidents/${incidentId}/transition`,
      headers: { cookie: cookieHeader },
      payload: { status: 'investigating', message: 'Reopening for verification' },
    });
    expect(reopenInc1.statusCode).toBe(200);
    expect(reopenInc1.json().status).toBe('investigating');
    expect(reopenInc1.json().resolvedAt).toBeNull();
    expect(reopenInc1.json().acknowledgedAt).toBe(ackedAt);

    // Incident queue sorting & filtering
    const sortedByNumberAsc = await app.inject({
      method: 'GET',
      url: '/v1/incidents?sortBy=incidentNumber&sortDir=asc&page=1&pageSize=10',
      headers: { cookie: cookieHeader },
    });
    expect(sortedByNumberAsc.statusCode).toBe(200);
    expect(
      sortedByNumberAsc
        .json()
        .items.map((i: { incidentNumber: number }) => i.incidentNumber),
    ).toEqual([1, 2]);

    const sortedBySeverityAsc = await app.inject({
      method: 'GET',
      url: '/v1/incidents?sortBy=severity&sortDir=asc',
      headers: { cookie: cookieHeader },
    });
    expect(sortedBySeverityAsc.statusCode).toBe(200);
    expect(sortedBySeverityAsc.json().items[0].severity).toBe('sev1');

    // Revoke integration key -> webhook rejected with 401
    const revokeRes = await app.inject({
      method: 'DELETE',
      url: `/v1/services/${service.id}/integrations/${integration.id}`,
      headers: { cookie: cookieHeader },
    });
    expect(revokeRes.statusCode).toBe(204);

    const revokedAttempt = await app.inject({
      method: 'POST',
      url: `/v1/ingest/${rawKey}`,
      payload: { summary: 'Should be rejected' },
    });
    expect(revokedAttempt.statusCode).toBe(401);
  });
});
