import { describe, expect, it } from 'vitest';
import {
  canTransitionIncidentStatus,
  hasMinimumRole,
  InboundAlertPayloadSchema,
  ListIncidentsQuerySchema,
} from '../index.js';

describe('incident lifecycle state machine', () => {
  it('permits valid lifecycle transitions and reopening', () => {
    expect(canTransitionIncidentStatus('triggered', 'acknowledged')).toBe(true);
    expect(canTransitionIncidentStatus('triggered', 'investigating')).toBe(true);
    expect(canTransitionIncidentStatus('triggered', 'resolved')).toBe(true);
    expect(canTransitionIncidentStatus('acknowledged', 'investigating')).toBe(true);
    expect(canTransitionIncidentStatus('acknowledged', 'mitigated')).toBe(true);
    expect(canTransitionIncidentStatus('acknowledged', 'resolved')).toBe(true);
    expect(canTransitionIncidentStatus('investigating', 'mitigated')).toBe(true);
    expect(canTransitionIncidentStatus('investigating', 'resolved')).toBe(true);
    expect(canTransitionIncidentStatus('mitigated', 'investigating')).toBe(true);
    expect(canTransitionIncidentStatus('mitigated', 'resolved')).toBe(true);
    expect(canTransitionIncidentStatus('resolved', 'investigating')).toBe(true);
  });

  it('rejects disallowed lifecycle transitions', () => {
    expect(canTransitionIncidentStatus('triggered', 'mitigated')).toBe(false);
    expect(canTransitionIncidentStatus('triggered', 'triggered')).toBe(false);
    expect(canTransitionIncidentStatus('investigating', 'triggered')).toBe(false);
    expect(canTransitionIncidentStatus('investigating', 'acknowledged')).toBe(false);
    expect(canTransitionIncidentStatus('resolved', 'triggered')).toBe(false);
    expect(canTransitionIncidentStatus('resolved', 'acknowledged')).toBe(false);
    expect(canTransitionIncidentStatus('resolved', 'mitigated')).toBe(false);
  });
});

describe('workspace role hierarchy', () => {
  it('enforces owner > admin > responder > viewer ordering', () => {
    expect(hasMinimumRole('owner', 'owner')).toBe(true);
    expect(hasMinimumRole('owner', 'viewer')).toBe(true);
    expect(hasMinimumRole('admin', 'owner')).toBe(false);
    expect(hasMinimumRole('admin', 'admin')).toBe(true);
    expect(hasMinimumRole('responder', 'admin')).toBe(false);
    expect(hasMinimumRole('responder', 'responder')).toBe(true);
    expect(hasMinimumRole('viewer', 'responder')).toBe(false);
    expect(hasMinimumRole('viewer', 'viewer')).toBe(true);
  });
});

describe('contract schemas', () => {
  it('applies defaults to inbound alert payloads', () => {
    const parsed = InboundAlertPayloadSchema.parse({
      summary: 'High 5xx error rate on checkout-api',
      dedupKey: 'checkout-5xx-us-east-1',
    });

    expect(parsed.action).toBe('trigger');
    expect(parsed.severity).toBe('sev3');
    expect(parsed.payload).toEqual({});
  });

  it('coerces pagination and sorting params on incident list queries', () => {
    const parsed = ListIncidentsQuerySchema.parse({
      status: 'triggered',
      sortBy: 'severity',
      sortDir: 'asc',
      page: '2',
      pageSize: '50',
    });

    expect(parsed.status).toBe('triggered');
    expect(parsed.sortBy).toBe('severity');
    expect(parsed.sortDir).toBe('asc');
    expect(parsed.page).toBe(2);
    expect(parsed.pageSize).toBe(50);
  });
});
