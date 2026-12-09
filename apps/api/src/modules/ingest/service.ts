import type {
  InboundAlertPayload,
  IngestAlertResponse,
  SimulateAlertRequest,
} from '@flarewatch/contracts';
import { sha256Hex } from '../../lib/crypto.js';
import { AppError } from '../../lib/errors.js';
import type { IngestRepository } from './repository.js';

export interface IngestService {
  ingestByIntegrationKey: (
    rawIntegrationKey: string,
    payload: InboundAlertPayload,
  ) => Promise<IngestAlertResponse>;
  simulateAlerts: (
    workspaceId: string,
    input: SimulateAlertRequest,
  ) => Promise<IngestAlertResponse[]>;
}

export function createIngestService(repository: IngestRepository): IngestService {
  return {
    async ingestByIntegrationKey(rawIntegrationKey, payload) {
      const keyHash = sha256Hex(rawIntegrationKey);
      const target = await repository.findActiveIntegrationByKeyHash(keyHash);
      if (!target) {
        throw new AppError({
          statusCode: 401,
          code: 'UNAUTHORIZED',
          message: 'Invalid or revoked integration key.',
        });
      }

      return repository.ingestAlert(target, payload);
    },

    async simulateAlerts(workspaceId, input) {
      const target = await repository.findServiceInWorkspace(
        workspaceId,
        input.serviceId,
      );
      if (!target) {
        throw new AppError({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'Service not found in active workspace.',
        });
      }

      const results: IngestAlertResponse[] = [];
      for (let i = 0; i < input.count; i += 1) {
        const alertPayload: InboundAlertPayload = {
          ...input.alert,
          source: input.alert.source ?? 'alert-simulator',
          payload: {
            ...input.alert.payload,
            simulatedBurstIndex: i + 1,
            simulatedBurstTotal: input.count,
          },
        };
        const result = await repository.ingestAlert(target, alertPayload);
        results.push(result);
      }

      return results;
    },
  };
}
