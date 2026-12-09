import { describe, expect, it } from 'vitest';
import { loadWorkerEnv } from '../lib/env.js';
import { PUBSUB_CHANNELS, QUEUE_NAMES } from '../queues/constants.js';

describe('worker queue, pubsub, and environment config', () => {
  it('exposes BullMQ queue names and incident pubsub channel', () => {
    expect(QUEUE_NAMES.ESCALATIONS).toBe('flarewatch-escalations');
    expect(QUEUE_NAMES.NOTIFICATIONS).toBe('flarewatch-notifications');
    expect(PUBSUB_CHANNELS.INCIDENT_EVENTS).toBe('flarewatch:events:incidents');
  });

  it('applies defaults when loading worker environment', () => {
    const env = loadWorkerEnv({});
    expect(env.NODE_ENV).toBe('development');
    expect(env.LOG_LEVEL).toBe('info');
    expect(env.REDIS_URL).toBe('redis://localhost:6379');
  });
});
