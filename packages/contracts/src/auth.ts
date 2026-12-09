import { z } from 'zod';
import { WorkspaceRoleSchema, type WorkspaceRole } from './enums.js';

const ROLE_WEIGHT: Readonly<Record<WorkspaceRole, number>> = {
  viewer: 1,
  responder: 2,
  admin: 3,
  owner: 4,
};

export function hasMinimumRole(
  actual: WorkspaceRole,
  required: WorkspaceRole,
): boolean {
  return ROLE_WEIGHT[actual] >= ROLE_WEIGHT[required];
}

export const SignUpSchema = z.object({
  email: z.email().trim().toLowerCase(),
  name: z.string().trim().min(2).max(100),
  password: z.string().min(8).max(128),
  workspaceName: z.string().trim().min(2).max(100).optional(),
});
export type SignUpInput = z.infer<typeof SignUpSchema>;

export const SignInSchema = z.object({
  email: z.email().trim().toLowerCase(),
  password: z.string().min(1).max(128),
});
export type SignInInput = z.infer<typeof SignInSchema>;

export const CreateWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      'Slug must be lowercase alphanumeric with hyphens',
    )
    .min(2)
    .max(60)
    .optional(),
});
export type CreateWorkspaceInput = z.infer<typeof CreateWorkspaceSchema>;

export const AuthUserSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  name: z.string(),
  createdAt: z.iso.datetime(),
});
export type AuthUser = z.infer<typeof AuthUserSchema>;

export const WorkspaceMembershipSchema = z.object({
  workspaceId: z.uuid(),
  name: z.string(),
  slug: z.string(),
  role: WorkspaceRoleSchema,
});
export type WorkspaceMembership = z.infer<typeof WorkspaceMembershipSchema>;

export const AuthSessionResponseSchema = z.object({
  user: AuthUserSchema,
  activeWorkspace: WorkspaceMembershipSchema,
  workspaces: z.array(WorkspaceMembershipSchema),
});
export type AuthSessionResponse = z.infer<typeof AuthSessionResponseSchema>;

export const WorkspaceMemberOptionSchema = z.object({
  userId: z.uuid(),
  name: z.string(),
  email: z.email(),
  role: WorkspaceRoleSchema,
});
export type WorkspaceMemberOption = z.infer<typeof WorkspaceMemberOptionSchema>;

export const ListWorkspaceMembersResponseSchema = z.object({
  items: z.array(WorkspaceMemberOptionSchema),
});
export type ListWorkspaceMembersResponse = z.infer<
  typeof ListWorkspaceMembersResponseSchema
>;
