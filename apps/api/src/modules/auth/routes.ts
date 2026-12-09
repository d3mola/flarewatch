import {
  AuthSessionResponseSchema,
  CreateWorkspaceSchema,
  ListWorkspaceMembersResponseSchema,
  SignInSchema,
  SignUpSchema,
  WorkspaceMembershipSchema,
} from '@flarewatch/contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { ApiEnv } from '../../lib/env.js';
import { AppError } from '../../lib/errors.js';
import {
  clearSessionCookie,
  requireAuth,
  setSessionCookie,
  setWorkspaceCookie,
} from '../../plugins/auth.js';
import type { AuthService } from './service.js';

export function registerAuthRoutes(
  app: FastifyInstance,
  authService: AuthService,
  env: ApiEnv,
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/v1/auth/signup',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Register a new user and initial workspace',
        body: SignUpSchema,
        response: {
          201: AuthSessionResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const result = await authService.signUp(request.body, {
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      });

      setSessionCookie(reply, env, result.sessionToken, result.expiresAt);
      setWorkspaceCookie(
        reply,
        env,
        result.response.activeWorkspace.workspaceId,
      );

      return reply.status(201).send(result.response);
    },
  );

  typedApp.post(
    '/v1/auth/signin',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Sign in with email and password',
        body: SignInSchema,
        response: {
          200: AuthSessionResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const result = await authService.signIn(request.body, {
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      });

      setSessionCookie(reply, env, result.sessionToken, result.expiresAt);
      setWorkspaceCookie(
        reply,
        env,
        result.response.activeWorkspace.workspaceId,
      );

      return reply.status(200).send(result.response);
    },
  );

  typedApp.post(
    '/v1/auth/signout',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Sign out and revoke current session',
        response: {
          204: z.undefined(),
        },
      },
    },
    async (request, reply) => {
      if (request.auth) {
        await authService.signOut(request.auth.sessionId);
      }
      clearSessionCookie(reply, env);
      return reply.status(204).send();
    },
  );

  typedApp.get(
    '/v1/auth/me',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Get authenticated user and workspace memberships',
        response: {
          200: AuthSessionResponseSchema,
        },
      },
    },
    async (request) => {
      const auth = requireAuth(request);
      return {
        user: auth.user,
        activeWorkspace: auth.activeWorkspace,
        workspaces: auth.workspaces,
      };
    },
  );

  typedApp.post(
    '/v1/workspaces',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Create a new workspace',
        body: CreateWorkspaceSchema,
        response: {
          201: WorkspaceMembershipSchema,
        },
      },
    },
    async (request, reply) => {
      const auth = requireAuth(request);
      const workspace = await authService.createWorkspace(
        auth.user.id,
        request.body,
      );
      setWorkspaceCookie(reply, env, workspace.workspaceId);
      return reply.status(201).send(workspace);
    },
  );

  typedApp.post(
    '/v1/workspaces/:workspaceId/switch',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Switch active workspace context',
        params: z.object({ workspaceId: z.uuid() }),
        response: {
          200: WorkspaceMembershipSchema,
        },
      },
    },
    async (request, reply) => {
      const auth = requireAuth(request);
      const membership = auth.workspaces.find(
        (w) => w.workspaceId === request.params.workspaceId,
      );
      if (!membership) {
        throw new AppError({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'Workspace membership not found.',
        });
      }

      setWorkspaceCookie(reply, env, membership.workspaceId);
      return reply.status(200).send(membership);
    },
  );

  typedApp.get(
    '/v1/workspaces/members',
    {
      schema: {
        tags: ['Auth'],
        summary: 'List members of the active workspace',
        response: {
          200: ListWorkspaceMembersResponseSchema,
        },
      },
    },
    async (request) => {
      const auth = requireAuth(request);
      const items = await authService.listWorkspaceMembers(
        auth.activeWorkspace.workspaceId,
      );
      return { items };
    },
  );
}
