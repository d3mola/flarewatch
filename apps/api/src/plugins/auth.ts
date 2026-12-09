import {
  hasMinimumRole,
  type AuthUser,
  type WorkspaceMembership,
  type WorkspaceRole,
} from '@flarewatch/contracts';
import type { Database } from '@flarewatch/db';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { sha256Hex } from '../lib/crypto.js';
import { shouldUseSecureCookies, type ApiEnv } from '../lib/env.js';
import { AppError } from '../lib/errors.js';
import { createAuthRepository } from '../modules/auth/repository.js';

export const WORKSPACE_COOKIE_NAME = 'flarewatch_workspace';

export interface AuthContext {
  sessionId: string;
  user: AuthUser;
  activeWorkspace: WorkspaceMembership;
  workspaces: WorkspaceMembership[];
}

declare module 'fastify' {
  interface FastifyRequest {
    auth: AuthContext | null;
  }
}

export function setSessionCookie(
  reply: FastifyReply,
  env: ApiEnv,
  rawToken: string,
  expiresAt: Date,
): void {
  reply.setCookie(env.SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: shouldUseSecureCookies(env),
    path: '/',
    expires: expiresAt,
  });
}

export function clearSessionCookie(reply: FastifyReply, env: ApiEnv): void {
  reply.clearCookie(env.SESSION_COOKIE_NAME, { path: '/' });
  reply.clearCookie(WORKSPACE_COOKIE_NAME, { path: '/' });
}

export function setWorkspaceCookie(
  reply: FastifyReply,
  env: ApiEnv,
  workspaceId: string,
): void {
  reply.setCookie(WORKSPACE_COOKIE_NAME, workspaceId, {
    httpOnly: true,
    sameSite: 'lax',
    secure: shouldUseSecureCookies(env),
    path: '/',
    maxAge: 60 * 60 * 24 * 90,
  });
}

export function registerAuthPlugin(
  app: FastifyInstance,
  options: { db?: Database; env: ApiEnv },
): void {
  app.decorateRequest('auth', null);

  if (!options.db) {
    return;
  }

  const authRepo = createAuthRepository(options.db);

  app.addHook('preHandler', async (request) => {
    const rawToken = request.cookies[options.env.SESSION_COOKIE_NAME];
    if (!rawToken) {
      request.auth = null;
      return;
    }

    const tokenHash = sha256Hex(rawToken);
    const sessionRecord = await authRepo.findSessionWithUser(tokenHash);
    if (!sessionRecord || sessionRecord.expiresAt.getTime() <= Date.now()) {
      request.auth = null;
      return;
    }

    const memberships = await authRepo.listUserWorkspaces(sessionRecord.user.id);
    if (memberships.length === 0) {
      request.auth = null;
      return;
    }

    const requestedWorkspaceId =
      (typeof request.headers['x-workspace-id'] === 'string'
        ? request.headers['x-workspace-id']
        : undefined) ?? request.cookies[WORKSPACE_COOKIE_NAME];

    const activeWorkspace =
      memberships.find((m) => m.workspaceId === requestedWorkspaceId) ??
      memberships[0]!;

    request.auth = {
      sessionId: sessionRecord.sessionId,
      user: {
        id: sessionRecord.user.id,
        email: sessionRecord.user.email,
        name: sessionRecord.user.name,
        createdAt: sessionRecord.user.createdAt.toISOString(),
      },
      activeWorkspace,
      workspaces: memberships,
    };
  });
}

export function requireAuth(request: FastifyRequest): AuthContext {
  if (!request.auth) {
    throw new AppError({
      statusCode: 401,
      code: 'UNAUTHORIZED',
      message: 'Authentication required.',
    });
  }
  return request.auth;
}

export function requireRole(
  request: FastifyRequest,
  minimumRole: WorkspaceRole,
): AuthContext {
  const auth = requireAuth(request);
  if (!hasMinimumRole(auth.activeWorkspace.role, minimumRole)) {
    throw new AppError({
      statusCode: 403,
      code: 'FORBIDDEN',
      message: `This action requires at least the '${minimumRole}' role.`,
    });
  }
  return auth;
}
