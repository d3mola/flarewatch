import type {
  CreatedIntegrationResponse,
  CreateIntegrationInput,
  CreateServiceInput,
  ServiceDetailResponse,
  ServiceSummary,
  UpdateServiceInput,
} from '@flarewatch/contracts';
import { generateIntegrationKey, slugify } from '../../lib/crypto.js';
import { AppError, isPgErrorCode } from '../../lib/errors.js';
import type { ServicesRepository } from './repository.js';

export interface ServicesService {
  listServices: (workspaceId: string) => Promise<ServiceSummary[]>;
  getServiceDetail: (
    workspaceId: string,
    serviceId: string,
  ) => Promise<ServiceDetailResponse>;
  createService: (
    workspaceId: string,
    input: CreateServiceInput,
  ) => Promise<ServiceSummary>;
  updateService: (
    workspaceId: string,
    serviceId: string,
    input: UpdateServiceInput,
  ) => Promise<ServiceSummary>;
  deleteService: (workspaceId: string, serviceId: string) => Promise<void>;
  createIntegration: (
    workspaceId: string,
    serviceId: string,
    input: CreateIntegrationInput,
  ) => Promise<CreatedIntegrationResponse>;
  revokeIntegration: (
    workspaceId: string,
    serviceId: string,
    integrationId: string,
  ) => Promise<void>;
}

export function createServicesService(
  repository: ServicesRepository,
): ServicesService {
  return {
    async listServices(workspaceId) {
      return repository.listByWorkspace(workspaceId);
    },

    async getServiceDetail(workspaceId, serviceId) {
      const service = await repository.findById(workspaceId, serviceId);
      if (!service) {
        throw new AppError({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'Service not found.',
        });
      }

      const integrations = await repository.listIntegrations(
        workspaceId,
        serviceId,
      );
      return { service, integrations };
    },

    async createService(workspaceId, input) {
      const slug = input.slug ?? slugify(input.name);
      if (await repository.slugExists(workspaceId, slug)) {
        throw new AppError({
          statusCode: 409,
          code: 'CONFLICT',
          message: `A service with slug '${slug}' already exists in this workspace.`,
        });
      }

      return repository.create({
        workspaceId,
        name: input.name,
        slug,
        description: input.description,
      });
    },

    async updateService(workspaceId, serviceId, input) {
      const existing = await repository.findById(workspaceId, serviceId);
      if (!existing) {
        throw new AppError({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'Service not found.',
        });
      }

      if (
        input.slug &&
        (await repository.slugExists(workspaceId, input.slug, serviceId))
      ) {
        throw new AppError({
          statusCode: 409,
          code: 'CONFLICT',
          message: `A service with slug '${input.slug}' already exists in this workspace.`,
        });
      }

      const updated = await repository.update({
        workspaceId,
        serviceId,
        name: input.name,
        slug: input.slug,
        description: input.description,
      });

      if (!updated) {
        throw new AppError({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'Service not found.',
        });
      }

      return updated;
    },

    async deleteService(workspaceId, serviceId) {
      try {
        const deleted = await repository.delete(workspaceId, serviceId);
        if (!deleted) {
          throw new AppError({
            statusCode: 404,
            code: 'NOT_FOUND',
            message: 'Service not found.',
          });
        }
      } catch (error) {
        if (isPgErrorCode(error, '23503')) {
          throw new AppError({
            statusCode: 409,
            code: 'CONFLICT',
            message:
              'Cannot delete a service that has associated incidents or alerts.',
          });
        }
        throw error;
      }
    },

    async createIntegration(workspaceId, serviceId, input) {
      const service = await repository.findById(workspaceId, serviceId);
      if (!service) {
        throw new AppError({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'Service not found.',
        });
      }

      const { rawKey, keyPrefix, keyHash } = generateIntegrationKey();
      const integration = await repository.createIntegration({
        workspaceId,
        serviceId,
        name: input.name,
        keyPrefix,
        keyHash,
      });

      return { integration, rawKey };
    },

    async revokeIntegration(workspaceId, serviceId, integrationId) {
      const revoked = await repository.revokeIntegration(
        workspaceId,
        serviceId,
        integrationId,
      );
      if (!revoked) {
        throw new AppError({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'Active integration key not found.',
        });
      }
    },
  };
}
