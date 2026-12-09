import type {
  WorkspaceMemberOption,
  WorkspaceMembership,
} from '@flarewatch/contracts';
import {
  sessions,
  users,
  workspaceMembers,
  workspaces,
  type Database,
} from '@flarewatch/db';
import { asc, eq } from 'drizzle-orm';

export interface AuthRepository {
  findUserByEmail: (email: string) => Promise<typeof users.$inferSelect | null>;
  findSessionWithUser: (tokenHash: string) => Promise<{
    sessionId: string;
    expiresAt: Date;
    user: typeof users.$inferSelect;
  } | null>;
  createUserWithWorkspace: (input: {
    email: string;
    name: string;
    passwordHash: string;
    workspaceName: string;
    workspaceSlug: string;
  }) => Promise<{
    user: typeof users.$inferSelect;
    workspace: typeof workspaces.$inferSelect;
  }>;
  createSession: (input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
    ipAddress?: string;
    userAgent?: string;
  }) => Promise<typeof sessions.$inferSelect>;
  deleteSessionById: (sessionId: string) => Promise<void>;
  listUserWorkspaces: (userId: string) => Promise<WorkspaceMembership[]>;
  createWorkspaceForUser: (input: {
    userId: string;
    name: string;
    slug: string;
  }) => Promise<WorkspaceMembership>;
  listWorkspaceMembers: (
    workspaceId: string,
  ) => Promise<WorkspaceMemberOption[]>;
  workspaceSlugExists: (slug: string) => Promise<boolean>;
}

export function createAuthRepository(db: Database): AuthRepository {
  return {
    async findUserByEmail(email) {
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      return user ?? null;
    },

    async findSessionWithUser(tokenHash) {
      const [row] = await db
        .select({
          sessionId: sessions.id,
          expiresAt: sessions.expiresAt,
          user: users,
        })
        .from(sessions)
        .innerJoin(users, eq(sessions.userId, users.id))
        .where(eq(sessions.tokenHash, tokenHash))
        .limit(1);
      return row ?? null;
    },

    async createUserWithWorkspace(input) {
      return db.transaction(async (tx) => {
        const [user] = await tx
          .insert(users)
          .values({
            email: input.email,
            name: input.name,
            passwordHash: input.passwordHash,
          })
          .returning();

        const [workspace] = await tx
          .insert(workspaces)
          .values({
            name: input.workspaceName,
            slug: input.workspaceSlug,
          })
          .returning();

        if (!user || !workspace) {
          throw new Error('Failed to create user and workspace');
        }

        await tx.insert(workspaceMembers).values({
          workspaceId: workspace.id,
          userId: user.id,
          role: 'owner',
        });

        return { user, workspace };
      });
    },

    async createSession(input) {
      const [session] = await db
        .insert(sessions)
        .values({
          userId: input.userId,
          tokenHash: input.tokenHash,
          expiresAt: input.expiresAt,
          ipAddress: input.ipAddress ?? null,
          userAgent: input.userAgent ?? null,
        })
        .returning();

      if (!session) {
        throw new Error('Failed to create session');
      }
      return session;
    },

    async deleteSessionById(sessionId) {
      await db.delete(sessions).where(eq(sessions.id, sessionId));
    },

    async listUserWorkspaces(userId) {
      return db
        .select({
          workspaceId: workspaces.id,
          name: workspaces.name,
          slug: workspaces.slug,
          role: workspaceMembers.role,
        })
        .from(workspaceMembers)
        .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
        .where(eq(workspaceMembers.userId, userId))
        .orderBy(asc(workspaces.createdAt));
    },

    async createWorkspaceForUser(input) {
      return db.transaction(async (tx) => {
        const [workspace] = await tx
          .insert(workspaces)
          .values({
            name: input.name,
            slug: input.slug,
          })
          .returning();

        if (!workspace) {
          throw new Error('Failed to create workspace');
        }

        await tx.insert(workspaceMembers).values({
          workspaceId: workspace.id,
          userId: input.userId,
          role: 'owner',
        });

        return {
          workspaceId: workspace.id,
          name: workspace.name,
          slug: workspace.slug,
          role: 'owner' as const,
        };
      });
    },

    async listWorkspaceMembers(workspaceId) {
      return db
        .select({
          userId: users.id,
          name: users.name,
          email: users.email,
          role: workspaceMembers.role,
        })
        .from(workspaceMembers)
        .innerJoin(users, eq(workspaceMembers.userId, users.id))
        .where(eq(workspaceMembers.workspaceId, workspaceId))
        .orderBy(asc(users.name));
    },

    async workspaceSlugExists(slug) {
      const [row] = await db
        .select({ id: workspaces.id })
        .from(workspaces)
        .where(eq(workspaces.slug, slug))
        .limit(1);
      return Boolean(row);
    },
  };
}
