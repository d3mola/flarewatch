import { randomBytes } from 'node:crypto';
import type {
  AuthSessionResponse,
  CreateWorkspaceInput,
  SignInInput,
  SignUpInput,
  WorkspaceMemberOption,
  WorkspaceMembership,
} from '@flarewatch/contracts';
import {
  generateOpaqueToken,
  hashPassword,
  sha256Hex,
  slugify,
  verifyPassword,
} from '../../lib/crypto.js';
import type { ApiEnv } from '../../lib/env.js';
import { AppError } from '../../lib/errors.js';
import type { AuthRepository } from './repository.js';

export interface AuthService {
  signUp: (
    input: SignUpInput,
    meta: { ipAddress?: string; userAgent?: string },
  ) => Promise<{
    sessionToken: string;
    expiresAt: Date;
    response: AuthSessionResponse;
  }>;
  signIn: (
    input: SignInInput,
    meta: { ipAddress?: string; userAgent?: string },
  ) => Promise<{
    sessionToken: string;
    expiresAt: Date;
    response: AuthSessionResponse;
  }>;
  signOut: (sessionId: string) => Promise<void>;
  createWorkspace: (
    userId: string,
    input: CreateWorkspaceInput,
  ) => Promise<WorkspaceMembership>;
  listWorkspaceMembers: (
    workspaceId: string,
  ) => Promise<WorkspaceMemberOption[]>;
}

export function createAuthService(
  repository: AuthRepository,
  env: ApiEnv,
): AuthService {
  async function resolveUniqueWorkspaceSlug(preferred: string): Promise<string> {
    const base = slugify(preferred);
    if (!(await repository.workspaceSlugExists(base))) {
      return base;
    }
    return `${base.slice(0, 50)}-${randomBytes(3).toString('hex')}`;
  }

  function nextExpiryDate(): Date {
    return new Date(Date.now() + env.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  }

  return {
    async signUp(input, meta) {
      const existing = await repository.findUserByEmail(input.email);
      if (existing) {
        throw new AppError({
          statusCode: 409,
          code: 'CONFLICT',
          message: 'An account with that email address already exists.',
        });
      }

      const passwordHash = await hashPassword(input.password);
      const workspaceName = input.workspaceName ?? `${input.name}'s Workspace`;
      const workspaceSlug = await resolveUniqueWorkspaceSlug(workspaceName);

      const { user, workspace } = await repository.createUserWithWorkspace({
        email: input.email,
        name: input.name,
        passwordHash,
        workspaceName,
        workspaceSlug,
      });

      const sessionToken = generateOpaqueToken();
      const expiresAt = nextExpiryDate();
      await repository.createSession({
        userId: user.id,
        tokenHash: sha256Hex(sessionToken),
        expiresAt,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      const membership: WorkspaceMembership = {
        workspaceId: workspace.id,
        name: workspace.name,
        slug: workspace.slug,
        role: 'owner',
      };

      return {
        sessionToken,
        expiresAt,
        response: {
          user: {
            id: user.id,
            email: user.email,
            name: user.name,
            createdAt: user.createdAt.toISOString(),
          },
          activeWorkspace: membership,
          workspaces: [membership],
        },
      };
    },

    async signIn(input, meta) {
      const user = await repository.findUserByEmail(input.email);
      if (!user) {
        throw new AppError({
          statusCode: 401,
          code: 'UNAUTHORIZED',
          message: 'Invalid email or password.',
        });
      }

      const valid = await verifyPassword(user.passwordHash, input.password);
      if (!valid) {
        throw new AppError({
          statusCode: 401,
          code: 'UNAUTHORIZED',
          message: 'Invalid email or password.',
        });
      }

      const workspacesList = await repository.listUserWorkspaces(user.id);
      const activeWorkspace = workspacesList[0];
      if (!activeWorkspace) {
        throw new AppError({
          statusCode: 403,
          code: 'FORBIDDEN',
          message: 'User does not belong to any workspace.',
        });
      }

      const sessionToken = generateOpaqueToken();
      const expiresAt = nextExpiryDate();
      await repository.createSession({
        userId: user.id,
        tokenHash: sha256Hex(sessionToken),
        expiresAt,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return {
        sessionToken,
        expiresAt,
        response: {
          user: {
            id: user.id,
            email: user.email,
            name: user.name,
            createdAt: user.createdAt.toISOString(),
          },
          activeWorkspace,
          workspaces: workspacesList,
        },
      };
    },

    async signOut(sessionId) {
      await repository.deleteSessionById(sessionId);
    },

    async createWorkspace(userId, input) {
      const slug = input.slug
        ? input.slug
        : await resolveUniqueWorkspaceSlug(input.name);

      if (input.slug && (await repository.workspaceSlugExists(input.slug))) {
        throw new AppError({
          statusCode: 409,
          code: 'CONFLICT',
          message: `Workspace slug '${input.slug}' is already taken.`,
        });
      }

      return repository.createWorkspaceForUser({
        userId,
        name: input.name,
        slug,
      });
    },

    async listWorkspaceMembers(workspaceId) {
      return repository.listWorkspaceMembers(workspaceId);
    },
  };
}
