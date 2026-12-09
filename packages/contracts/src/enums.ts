import { z } from 'zod';

export const WORKSPACE_ROLES = ['owner', 'admin', 'responder', 'viewer'] as const;
export const WorkspaceRoleSchema = z.enum(WORKSPACE_ROLES);
export type WorkspaceRole = z.infer<typeof WorkspaceRoleSchema>;

export const INCIDENT_STATUSES = [
  'triggered',
  'acknowledged',
  'investigating',
  'mitigated',
  'resolved',
] as const;
export const IncidentStatusSchema = z.enum(INCIDENT_STATUSES);
export type IncidentStatus = z.infer<typeof IncidentStatusSchema>;

export const INCIDENT_SEVERITIES = ['sev1', 'sev2', 'sev3', 'sev4'] as const;
export const IncidentSeveritySchema = z.enum(INCIDENT_SEVERITIES);
export type IncidentSeverity = z.infer<typeof IncidentSeveritySchema>;

export const INCIDENT_EVENT_TYPES = [
  'incident_created',
  'alert_attached',
  'status_changed',
  'severity_changed',
  'assignee_changed',
  'note_added',
] as const;
export const IncidentEventTypeSchema = z.enum(INCIDENT_EVENT_TYPES);
export type IncidentEventType = z.infer<typeof IncidentEventTypeSchema>;

export const ALERT_EVENT_ACTIONS = ['trigger', 'resolve'] as const;
export const AlertEventActionSchema = z.enum(ALERT_EVENT_ACTIONS);
export type AlertEventAction = z.infer<typeof AlertEventActionSchema>;

export const INCIDENT_STATUS_TRANSITIONS: Readonly<
  Record<IncidentStatus, readonly IncidentStatus[]>
> = {
  triggered: ['acknowledged', 'investigating', 'resolved'],
  acknowledged: ['investigating', 'mitigated', 'resolved'],
  investigating: ['mitigated', 'resolved'],
  mitigated: ['investigating', 'resolved'],
  resolved: ['investigating'],
};

export function canTransitionIncidentStatus(
  from: IncidentStatus,
  to: IncidentStatus,
): boolean {
  return INCIDENT_STATUS_TRANSITIONS[from].includes(to);
}
