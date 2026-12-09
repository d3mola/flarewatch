import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { loadEnv } from '../lib/env.js';

describe('Flarewatch API health & OpenAPI endpoints', () => {
  const env = loadEnv({ NODE_ENV: 'test', LOG_LEVEL: 'silent' });
  const apps: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterEach(async () => {
    while (apps.length > 0) {
      const app = apps.pop();
      await app?.close();
    }
  });

  it('returns 200 OK for /healthz', async () => {
    const app = await buildApp({ env });
    apps.push(app);

    const response = await app.inject({
      method: 'GET',
      url: '/healthz',
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.status).toBe('ok');
    expect(body.service).toBe('flarewatch-api');
  });

  it('returns 200 ready for /readyz when dependencies are up', async () => {
    const app = await buildApp({
      env,
      healthRepository: {
        async checkDependencies() {
          return { database: 'up', redis: 'up' };
        },
      },
    });
    apps.push(app);

    const response = await app.inject({
      method: 'GET',
      url: '/readyz',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'ready',
      service: 'flarewatch-api',
      checks: { database: 'up', redis: 'up' },
    });
  });

  it('returns 503 degraded for /readyz when a dependency is down', async () => {
    const app = await buildApp({
      env,
      healthRepository: {
        async checkDependencies() {
          return { database: 'down', redis: 'up' };
        },
      },
    });
    apps.push(app);

    const response = await app.inject({
      method: 'GET',
      url: '/readyz',
    });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({
      status: 'degraded',
      checks: { database: 'down', redis: 'up' },
    });
  });

  it('serves the OpenAPI document generated from Zod schemas', async () => {
    const app = await buildApp({ env });
    apps.push(app);

    const response = await app.inject({
      method: 'GET',
      url: '/docs/openapi.json',
    });

    expect(response.statusCode).toBe(200);
    const spec = response.json();
    expect(spec.info.title).toBe('Flarewatch API');
    expect(spec.paths['/healthz']).toBeDefined();
    expect(spec.paths['/readyz']).toBeDefined();
  });
});
