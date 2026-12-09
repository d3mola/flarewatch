import { z } from 'zod';
import {
  AlertEventActionSchema,
  IncidentSeveritySchema,
  IncidentStatusSchema,
} from './enums.js';

export const InboundAlertPayloadSchema = z.object({
  action: AlertEventActionSchema.default('trigger'),
  summary: z.string().trim().min(1).max(300),
  severity: IncidentSeveritySchema.default('sev3'),
  dedupKey: z.string().trim().min(1).max(200).optional(),
  source: z.string().trim().min(1).max(120).optional(),
  payload: z.record(z.string(), z.unknown()).default({}),
});
export type InboundAlertPayload = z.infer<typeof InboundAlertPayloadSchema>;

export const IngestAlertResponseSchema = z.object({
  incidentId: z.uuid().nullable(),
  incidentNumber: z.number().int().positive().nullable(),
  incidentStatus: IncidentStatusSchema.nullable(),
  alertId: z.uuid().nullable(),
  deduplicated: z.boolean(),
  outcome: z.enum(['created', 'deduplicated', 'resolved', 'noop']),
});
export type IngestAlertResponse = z.infer<typeof IngestAlertResponseSchema>;

export const SimulateAlertRequestSchema = z.object({
  serviceId: z.uuid(),
  count: z.coerce.number().int().min(1).max(10).default(1),
  alert: InboundAlertPayloadSchema,
});
export type SimulateAlertRequest = z.infer<typeof SimulateAlertRequestSchema>;

export const SimulateAlertResponseSchema = z.object({
  results: z.array(IngestAlertResponseSchema),
});
export type SimulateAlertResponse = z.infer<typeof SimulateAlertResponseSchema>;
