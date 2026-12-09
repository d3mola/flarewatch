import { z } from 'zod';

export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
  service: z.string(),
  timestamp: z.iso.datetime(),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export const DependencyStatusSchema = z.enum(['up', 'down', 'skipped']);
export type DependencyStatus = z.infer<typeof DependencyStatusSchema>;

export const ReadinessResponseSchema = z.object({
  status: z.enum(['ready', 'degraded']),
  service: z.string(),
  timestamp: z.iso.datetime(),
  checks: z.object({
    database: DependencyStatusSchema,
    redis: DependencyStatusSchema,
  }),
});
export type ReadinessResponse = z.infer<typeof ReadinessResponseSchema>;
