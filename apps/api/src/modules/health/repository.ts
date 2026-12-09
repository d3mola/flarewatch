import type { DependencyStatus } from '@flarewatch/contracts';
import type { DatabaseClient } from '@flarewatch/db';
import { Redis } from 'ioredis';

export interface ReadinessChecks {
  database: DependencyStatus;
  redis: DependencyStatus;
}

export interface HealthRepository {
  checkDependencies: () => Promise<ReadinessChecks>;
}

export function createHealthRepository(options: {
  dbClient?: DatabaseClient;
  redisUrl?: string;
}): HealthRepository {
  return {
    async checkDependencies(): Promise<ReadinessChecks> {
      const database: DependencyStatus = options.dbClient
        ? (await options.dbClient.checkConnection())
          ? 'up'
          : 'down'
        : 'skipped';

      let redis: DependencyStatus = 'skipped';
      if (options.redisUrl) {
        const client = new Redis(options.redisUrl, {
          lazyConnect: true,
          maxRetriesPerRequest: 1,
          connectTimeout: 2_000,
        });
        try {
          await client.connect();
          const pong = await client.ping();
          redis = pong === 'PONG' ? 'up' : 'down';
        } catch {
          redis = 'down';
        } finally {
          client.disconnect();
        }
      }

      return { database, redis };
    },
  };
}
