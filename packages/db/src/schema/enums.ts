import { pgEnum } from 'drizzle-orm/pg-core';
import {
  ALERT_EVENT_ACTIONS,
  INCIDENT_EVENT_TYPES,
  INCIDENT_SEVERITIES,
  INCIDENT_STATUSES,
  WORKSPACE_ROLES,
} from '@flarewatch/contracts';

export const workspaceRoleEnum = pgEnum('workspace_role', WORKSPACE_ROLES);
export const incidentStatusEnum = pgEnum('incident_status', INCIDENT_STATUSES);
export const incidentSeverityEnum = pgEnum(
  'incident_severity',
  INCIDENT_SEVERITIES,
);
export const incidentEventTypeEnum = pgEnum(
  'incident_event_type',
  INCIDENT_EVENT_TYPES,
);
export const alertEventActionEnum = pgEnum(
  'alert_event_action',
  ALERT_EVENT_ACTIONS,
);
