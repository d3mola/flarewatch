import { z } from 'zod';

const slugField = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'Slug must be lowercase alphanumeric with hyphens',
  )
  .min(2)
  .max(60);

export const CreateServiceSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: slugField.optional(),
  description: z.string().trim().max(500).optional(),
});
export type CreateServiceInput = z.infer<typeof CreateServiceSchema>;

export const UpdateServiceSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  slug: slugField.optional(),
  description: z.string().trim().max(500).nullable().optional(),
});
export type UpdateServiceInput = z.infer<typeof UpdateServiceSchema>;

export const ServiceSummarySchema = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  openIncidentCount: z.number().int().nonnegative(),
  integrationCount: z.number().int().nonnegative(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type ServiceSummary = z.infer<typeof ServiceSummarySchema>;

export const ListServicesResponseSchema = z.object({
  items: z.array(ServiceSummarySchema),
});
export type ListServicesResponse = z.infer<typeof ListServicesResponseSchema>;

export const CreateIntegrationSchema = z.object({
  name: z.string().trim().min(2).max(100),
});
export type CreateIntegrationInput = z.infer<typeof CreateIntegrationSchema>;

export const ServiceIntegrationSchema = z.object({
  id: z.uuid(),
  serviceId: z.uuid(),
  name: z.string(),
  keyPrefix: z.string(),
  lastUsedAt: z.iso.datetime().nullable(),
  revokedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type ServiceIntegration = z.infer<typeof ServiceIntegrationSchema>;

export const ServiceDetailResponseSchema = z.object({
  service: ServiceSummarySchema,
  integrations: z.array(ServiceIntegrationSchema),
});
export type ServiceDetailResponse = z.infer<typeof ServiceDetailResponseSchema>;

export const CreatedIntegrationResponseSchema = z.object({
  integration: ServiceIntegrationSchema,
  rawKey: z.string(),
});
export type CreatedIntegrationResponse = z.infer<
  typeof CreatedIntegrationResponseSchema
>;
