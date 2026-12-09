import { getTableConfig } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import {
  alerts,
  incidents,
  services,
  workspaceMembers,
} from '../schema/index.js';

describe('Flarewatch Drizzle schema constraints', () => {
  it('defines the partial unique index for atomic open-incident deduplication', () => {
    const config = getTableConfig(incidents);
    const dedupIndex = config.indexes.find(
      (idx) => idx.config.name === 'incidents_open_dedup_key_uidx',
    );

    expect(dedupIndex).toBeDefined();
    expect(dedupIndex?.config.unique).toBe(true);
    expect(dedupIndex?.config.where).toBeDefined();
  });

  it('defines a workspace-scoped unique index for sequential incident numbers', () => {
    const config = getTableConfig(incidents);
    const numberIndex = config.indexes.find(
      (idx) => idx.config.name === 'incidents_workspace_number_uidx',
    );

    expect(numberIndex).toBeDefined();
    expect(numberIndex?.config.unique).toBe(true);
  });

  it('defines a GIN index on alerts.payload JSONB column', () => {
    const config = getTableConfig(alerts);
    const ginIndex = config.indexes.find(
      (idx) => idx.config.name === 'alerts_payload_gin_idx',
    );

    expect(ginIndex).toBeDefined();
    expect(ginIndex?.config.method).toBe('gin');
  });

  it('enforces unique workspace-scoped service slugs and memberships', () => {
    const serviceConfig = getTableConfig(services);
    const slugIndex = serviceConfig.indexes.find(
      (idx) => idx.config.name === 'services_workspace_slug_uidx',
    );
    expect(slugIndex?.config.unique).toBe(true);

    const memberConfig = getTableConfig(workspaceMembers);
    const memberIndex = memberConfig.indexes.find(
      (idx) => idx.config.name === 'workspace_members_workspace_user_uidx',
    );
    expect(memberIndex?.config.unique).toBe(true);
  });
});
