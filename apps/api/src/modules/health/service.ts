import type { HealthResponse, ReadinessResponse } from '@flarewatch/contracts';
import type { HealthRepository } from './repository.js';

export interface HealthService {
  getLiveness: () => HealthResponse;
  getReadiness: () => Promise<{ isReady: boolean; payload: ReadinessResponse }>;
}

export function createHealthService(
  repository: HealthRepository,
): HealthService {
  return {
    getLiveness(): HealthResponse {
      return {
        status: 'ok',
        service: 'flarewatch-api',
        timestamp: new Date().toISOString(),
      };
    },

    async getReadiness(): Promise<{
      isReady: boolean;
      payload: ReadinessResponse;
    }> {
      const checks = await repository.checkDependencies();
      const isReady = checks.database !== 'down' && checks.redis !== 'down';

      return {
        isReady,
        payload: {
          status: isReady ? 'ready' : 'degraded',
          service: 'flarewatch-api',
          timestamp: new Date().toISOString(),
          checks,
        },
      };
    },
  };
}
