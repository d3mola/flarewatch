import { z } from 'zod';
import {
  AlertEventActionSchema,
  IncidentEventTypeSchema,
  IncidentSeveritySchema,
  IncidentStatusSchema,
} from './enums.js';

export const INCIDENT_SORT_FIELDS = [
  'triggeredAt',
  'severity',
  'status',
  'incidentNumber',
  'alertCount',
] as const;
export const IncidentSortFieldSchema = z.enum(INCIDENT_SORT_FIELDS);
export type IncidentSortField = z.infer<typeof IncidentSortFieldSchema>;

export const SORT_DIRECTIONS = ['asc', 'desc'] as const;
export const SortDirectionSchema = z.enum(SORT_DIRECTIONS);
export type SortDirection = z.infer<typeof SortDirectionSchema>;

export const ListIncidentsQuerySchema = z.object({
  status: IncidentStatusSchema.optional(),
  severity: IncidentSeveritySchema.optional(),
  serviceId: z.uuid().optional(),
  search: z.string().trim().max(120).optional(),
  sortBy: IncidentSortFieldSchema.default('triggeredAt'),
  sortDir: SortDirectionSchema.default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type ListIncidentsQuery = z.infer<typeof ListIncidentsQuerySchema>;

export const CreateIncidentSchema = z.object({
  serviceId: z.uuid(),
  title: z.string().trim().min(3).max(300),
  description: z.string().trim().max(5000).optional(),
  severity: IncidentSeveritySchema.default('sev3'),
  dedupKey: z.string().trim().min(1).max(200).optional(),
});
export type CreateIncidentInput = z.infer<typeof CreateIncidentSchema>;

export const UpdateIncidentSchema = z.object({
  severity: IncidentSeveritySchema.optional(),
  assigneeId: z.uuid().nullable().optional(),
  title: z.string().trim().min(3).max(300).optional(),
  description: z.string().trim().max(5000).nullable().optional(),
});
export type UpdateIncidentInput = z.infer<typeof UpdateIncidentSchema>;

export const TransitionIncidentStatusSchema = z.object({
  status: IncidentStatusSchema,
  message: z.string().trim().max(2000).optional(),
});
export type TransitionIncidentStatus = z.infer<
  typeof TransitionIncidentStatusSchema
>;

export const AddIncidentNoteSchema = z.object({
  message: z.string().trim().min(1).max(5000),
});
export type AddIncidentNote = z.infer<typeof AddIncidentNoteSchema>;

export const IncidentSummarySchema = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  serviceId: z.uuid(),
  serviceName: z.string(),
  serviceSlug: z.string(),
  incidentNumber: z.number().int().positive(),
  title: z.string(),
  description: z.string().nullable(),
  status: IncidentStatusSchema,
  severity: IncidentSeveritySchema,
  dedupKey: z.string().nullable(),
  assigneeId: z.uuid().nullable(),
  assigneeName: z.string().nullable(),
  alertCount: z.number().int().nonnegative(),
  triggeredAt: z.iso.datetime(),
  acknowledgedAt: z.iso.datetime().nullable(),
  resolvedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type IncidentSummary = z.infer<typeof IncidentSummarySchema>;

export const ListIncidentsResponseSchema = z.object({
  items: z.array(IncidentSummarySchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});
export type ListIncidentsResponse = z.infer<typeof ListIncidentsResponseSchema>;

export const AlertItemSchema = z.object({
  id: z.uuid(),
  incidentId: z.uuid(),
  serviceId: z.uuid(),
  integrationId: z.uuid().nullable(),
  dedupKey: z.string().nullable(),
  action: AlertEventActionSchema,
  severity: IncidentSeveritySchema,
  summary: z.string(),
  source: z.string().nullable(),
  payload: z.record(z.string(), z.unknown()),
  receivedAt: z.iso.datetime(),
});
export type AlertItem = z.infer<typeof AlertItemSchema>;

export const IncidentEventItemSchema = z.object({
  id: z.uuid(),
  incidentId: z.uuid(),
  actorUserId: z.uuid().nullable(),
  actorName: z.string().nullable(),
  eventType: IncidentEventTypeSchema,
  message: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()),
  createdAt: z.iso.datetime(),
});
export type IncidentEventItem = z.infer<typeof IncidentEventItemSchema>;

export const IncidentDetailResponseSchema = z.object({
  incident: IncidentSummarySchema,
  allowedTransitions: z.array(IncidentStatusSchema),
  alerts: z.array(AlertItemSchema),
  events: z.array(IncidentEventItemSchema),
});
export type IncidentDetailResponse = z.infer<
  typeof IncidentDetailResponseSchema
>;
