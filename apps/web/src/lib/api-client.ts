import {
  ApiErrorResponseSchema,
  AuthSessionResponseSchema,
  CreatedIntegrationResponseSchema,
  HealthResponseSchema,
  IncidentDetailResponseSchema,
  IncidentEventItemSchema,
  IncidentSummarySchema,
  IngestAlertResponseSchema,
  ListIncidentsResponseSchema,
  ListServicesResponseSchema,
  ListWorkspaceMembersResponseSchema,
  ServiceDetailResponseSchema,
  ServiceSummarySchema,
  SimulateAlertResponseSchema,
  WorkspaceMembershipSchema,
  type AddIncidentNote,
  type AuthSessionResponse,
  type CreatedIntegrationResponse,
  type CreateIncidentInput,
  type CreateIntegrationInput,
  type CreateServiceInput,
  type CreateWorkspaceInput,
  type HealthResponse,
  type InboundAlertPayload,
  type IncidentDetailResponse,
  type IncidentEventItem,
  type IncidentSummary,
  type IngestAlertResponse,
  type ListIncidentsQuery,
  type ListIncidentsResponse,
  type ListServicesResponse,
  type ListWorkspaceMembersResponse,
  type ServiceDetailResponse,
  type ServiceSummary,
  type SignInInput,
  type SignUpInput,
  type SimulateAlertRequest,
  type SimulateAlertResponse,
  type TransitionIncidentStatus,
  type UpdateIncidentInput,
  type UpdateServiceInput,
  type WorkspaceMembership,
} from '@flarewatch/contracts';
import type { z } from 'zod';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') ?? '/api';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

async function parseError(response: Response): Promise<ApiClientError> {
  let code = 'HTTP_ERROR';
  let message = `Request failed (${response.status})`;
  try {
    const json: unknown = await response.json();
    const parsed = ApiErrorResponseSchema.safeParse(json);
    if (parsed.success) {
      code = parsed.data.error.code;
      message = parsed.data.error.message;
    }
  } catch {
    // keep status fallback
  }
  return new ApiClientError(response.status, code, message);
}

async function requestJson<T>(
  path: string,
  schema: z.ZodType<T>,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    credentials: 'include',
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });

  if (!response.ok) {
    throw await parseError(response);
  }

  const data: unknown = await response.json();
  return schema.parse(data);
}

async function requestEmpty(path: string, init?: RequestInit): Promise<void> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    credentials: 'include',
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });

  if (!response.ok) {
    throw await parseError(response);
  }
}

// Health
export function fetchApiHealth(): Promise<HealthResponse> {
  return requestJson('/healthz', HealthResponseSchema);
}

// Auth & Workspaces
export async function fetchMe(): Promise<AuthSessionResponse | null> {
  try {
    return await requestJson('/v1/auth/me', AuthSessionResponseSchema);
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 401) {
      return null;
    }
    throw error;
  }
}

export function signIn(input: SignInInput): Promise<AuthSessionResponse> {
  return requestJson('/v1/auth/signin', AuthSessionResponseSchema, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function signUp(input: SignUpInput): Promise<AuthSessionResponse> {
  return requestJson('/v1/auth/signup', AuthSessionResponseSchema, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function signOut(): Promise<void> {
  return requestEmpty('/v1/auth/signout', { method: 'POST' });
}

export function createWorkspace(
  input: CreateWorkspaceInput,
): Promise<WorkspaceMembership> {
  return requestJson('/v1/workspaces', WorkspaceMembershipSchema, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function switchWorkspace(
  workspaceId: string,
): Promise<WorkspaceMembership> {
  return requestJson(
    `/v1/workspaces/${workspaceId}/switch`,
    WorkspaceMembershipSchema,
    { method: 'POST' },
  );
}

export function listWorkspaceMembers(): Promise<ListWorkspaceMembersResponse> {
  return requestJson(
    '/v1/workspaces/members',
    ListWorkspaceMembersResponseSchema,
  );
}

// Services & Integrations
export function listServices(): Promise<ListServicesResponse> {
  return requestJson('/v1/services', ListServicesResponseSchema);
}

export function createService(
  input: CreateServiceInput,
): Promise<ServiceSummary> {
  return requestJson('/v1/services', ServiceSummarySchema, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateService(
  serviceId: string,
  input: UpdateServiceInput,
): Promise<ServiceSummary> {
  return requestJson(`/v1/services/${serviceId}`, ServiceSummarySchema, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function deleteService(serviceId: string): Promise<void> {
  return requestEmpty(`/v1/services/${serviceId}`, { method: 'DELETE' });
}

export function getServiceDetail(
  serviceId: string,
): Promise<ServiceDetailResponse> {
  return requestJson(`/v1/services/${serviceId}`, ServiceDetailResponseSchema);
}

export function createIntegration(
  serviceId: string,
  input: CreateIntegrationInput,
): Promise<CreatedIntegrationResponse> {
  return requestJson(
    `/v1/services/${serviceId}/integrations`,
    CreatedIntegrationResponseSchema,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
}

export function revokeIntegration(
  serviceId: string,
  integrationId: string,
): Promise<void> {
  return requestEmpty(
    `/v1/services/${serviceId}/integrations/${integrationId}`,
    { method: 'DELETE' },
  );
}

// Incidents
export function listIncidents(
  query: Partial<ListIncidentsQuery> = {},
): Promise<ListIncidentsResponse> {
  const params = new URLSearchParams();
  if (query.status) params.set('status', query.status);
  if (query.severity) params.set('severity', query.severity);
  if (query.serviceId) params.set('serviceId', query.serviceId);
  if (query.search) params.set('search', query.search);
  if (query.sortBy) params.set('sortBy', query.sortBy);
  if (query.sortDir) params.set('sortDir', query.sortDir);
  if (query.page) params.set('page', String(query.page));
  if (query.pageSize) params.set('pageSize', String(query.pageSize));
  const qs = params.toString();
  return requestJson(
    `/v1/incidents${qs ? `?${qs}` : ''}`,
    ListIncidentsResponseSchema,
  );
}

export function createIncident(
  input: CreateIncidentInput,
): Promise<IncidentSummary> {
  return requestJson('/v1/incidents', IncidentSummarySchema, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function getIncidentDetail(
  incidentId: string,
): Promise<IncidentDetailResponse> {
  return requestJson(
    `/v1/incidents/${incidentId}`,
    IncidentDetailResponseSchema,
  );
}

export function transitionIncidentStatus(
  incidentId: string,
  input: TransitionIncidentStatus,
): Promise<IncidentSummary> {
  return requestJson(
    `/v1/incidents/${incidentId}/transition`,
    IncidentSummarySchema,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
}

export function updateIncident(
  incidentId: string,
  input: UpdateIncidentInput,
): Promise<IncidentSummary> {
  return requestJson(`/v1/incidents/${incidentId}`, IncidentSummarySchema, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function addIncidentNote(
  incidentId: string,
  input: AddIncidentNote,
): Promise<IncidentEventItem> {
  return requestJson(
    `/v1/incidents/${incidentId}/notes`,
    IncidentEventItemSchema,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
}

// Ingestion & Simulator
export function simulateAlerts(
  input: SimulateAlertRequest,
): Promise<SimulateAlertResponse> {
  return requestJson('/v1/simulator/fire', SimulateAlertResponseSchema, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function ingestWebhookAlert(
  integrationKey: string,
  payload: InboundAlertPayload,
): Promise<IngestAlertResponse> {
  return requestJson(
    `/v1/ingest/${encodeURIComponent(integrationKey)}`,
    IngestAlertResponseSchema,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}
