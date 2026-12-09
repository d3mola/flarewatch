# Flarewatch Architecture

This document describes the system architecture, runtime boundaries, security model, and Phase 1 PostgreSQL schema for **Flarewatch**.

---

## 1. System Context & Runtime Boundaries

Flarewatch is organized as a `pnpm` + Turborepo monorepo separating deployable runtimes (`apps/*`) from shared internal libraries (`packages/*`).

```text
                    ┌──────────────────────────────┐
                    │       Browser Client         │
                    │  apps/web (Vite + TanStack)  │
                    └──────────────┬───────────────┘
                                   │ HTTP / JSON
                                   ▼
┌───────────────────┐   ┌──────────────────────────────┐   ┌───────────────────────┐
│ Monitoring Tools  │──▶│          apps/api            │◀─▶│     PostgreSQL 16     │
│ (Webhooks / CLI)  │   │  Fastify + Zod + Pino        │   │  (packages/db schema) │
└───────────────────┘   └──────────────┬───────────────┘   └───────────────────────┘
                                       │ BullMQ / Redis Pub/Sub (Phase 2)
                                       ▼
                        ┌──────────────────────────────┐
                        │            Redis 7           │
                        └──────────────┬───────────────┘
                                       │
                                       ▼
                        ┌──────────────────────────────┐   ┌───────────────────────┐
                        │         apps/worker          │──▶│ SMTP (Mailpit) / HTTP │
                        │  BullMQ Worker Scaffold      │   │   Webhooks (Phase 2)  │
                        └──────────────────────────────┘   └───────────────────────┘
```

### Package & App Responsibilities

| Path | Package | Responsibility |
| --- | --- | --- |
| `apps/api` | `@flarewatch/api` | Stateless Fastify HTTP API organized into strict feature modules (`modules/<domain>/{routes,service,repository}.ts`), plugins (`plugins/`), and utilities (`lib/`). |
| `apps/worker` | `@flarewatch/worker` | Standalone Node.js worker process defining BullMQ queues (`flarewatch-escalations`, `flarewatch-notifications`) and Redis Pub/Sub channel (`flarewatch:events:incidents`). |
| `apps/web` | `@flarewatch/web` | Single-page React application built with Vite, TanStack Router (file-based routes + Zod-validated search params), TanStack Query, TanStack Table, TanStack Form, and Tailwind CSS. |
| `packages/db` | `@flarewatch/db` | Drizzle ORM PostgreSQL schema, enums, indexes, versioned SQL migrations (`migrations/`), connection pool factory, and idempotent seed script. |
| `packages/contracts` | `@flarewatch/contracts` | Shared Zod validation schemas, enums, RBAC role rank checks, incident state machine transition rules, error codes, and API DTO types. |
| `packages/config` | `@flarewatch/config` | Shared strict TypeScript and ESLint flat configurations for Node and React workspaces. |

---

## 2. Backend Module Conventions (`apps/api`)

Every domain feature in `apps/api/src/modules/<domain>/` follows a strict three-layer separation:

1. **`routes.ts`** — Fastify route registration using `fastify-type-provider-zod` for `params`, `querystring`, `body`, and `response`. Contains no SQL or domain rules.
2. **`service.ts`** — Business logic, validation, authorization orchestration, and error mapping.
3. **`repository.ts`** — Drizzle ORM queries and PostgreSQL transactions (including advisory locking for atomic concurrency control).

Cross-cutting concerns live in `src/plugins/` (OpenAPI/Scalar, centralized error handler, cookie session authentication) and `src/lib/` (validated environment config, Argon2id/SHA-256 cryptography, typed `AppError` hierarchy).

---

## 3. Incident Lifecycle State Machine

Incidents follow a strict, auditable state machine enforced in `@flarewatch/contracts` and persisted inside PostgreSQL transactions alongside append-only entries in `incident_events`:

```text
  triggered ──▶ acknowledged ──▶ investigating ──▶ mitigated ──▶ resolved
      │               │                │               │
      ├───────────────┼────────────────┴───────────────┘ (direct resolve allowed)
      └───────────────┴──────────────────────────────────▶ investigating
```

Allowed transitions:
- `triggered` → `acknowledged`, `investigating`, `resolved`
- `acknowledged` → `investigating`, `mitigated`, `resolved`
- `investigating` → `mitigated`, `resolved`
- `mitigated` → `investigating`, `resolved`
- `resolved` → `investigating` (reopen, clearing `resolved_at` with audit event)

Timestamp invariants:
- `triggered_at` is set on creation.
- `acknowledged_at` is set once on the first transition out of `triggered` and preserved across subsequent transitions (including reopens).
- `resolved_at` is set when entering `resolved` (via UI/API or `resolve` webhook) and cleared to `NULL` when reopened.

---

## 4. Security & Multi-Tenancy Model

1. **Tenant Isolation:** Every domain entity (`services`, `service_integrations`, `incidents`, `alerts`, `incident_events`) carries a `workspace_id` foreign key and every repository query filters by the authenticated `activeWorkspace.workspaceId`.
2. **Authentication:** Self-contained HTTP-only, `SameSite=Lax` cookie sessions (`flarewatch_session`) backed by PostgreSQL (`sessions.token_hash` stores a SHA-256 digest of the opaque token) and Argon2id password hashes (`users.password_hash`). Cookies default to `Secure` in production for non-localhost origins (or explicitly via `COOKIE_SECURE`).
3. **RBAC:** Workspace memberships enforce four hierarchical roles: `owner` > `admin` > `responder` > `viewer`.
   - `viewer`: read-only access to workspace overview, services, incidents, alerts, and timeline.
   - `responder`: declare/update/transition incidents, append timeline notes, and fire the alert simulator.
   - `admin` / `owner`: create, update, and delete services; generate and revoke webhook integration keys.
4. **Scoped Webhook Integration Keys:** External alert ingestion (`POST /v1/ingest/:integrationKey`) authenticates via per-service keys (`flw_live_...`). Only the prefix (`key_prefix`) and SHA-256 digest (`key_hash`) are stored; raw keys are returned once on creation and can be revoked immediately.

---

## 5. Phase 1 PostgreSQL Schema Design

All primary keys use `uuid` (`defaultRandom()`). All timestamps use `timestamptz` (`withTimezone: true`) in UTC.

### 5.1 PostgreSQL Enums

- `workspace_role`: `'owner' | 'admin' | 'responder' | 'viewer'`
- `incident_status`: `'triggered' | 'acknowledged' | 'investigating' | 'mitigated' | 'resolved'`
- `incident_severity`: `'sev1' | 'sev2' | 'sev3' | 'sev4'`
- `incident_event_type`: `'incident_created' | 'alert_attached' | 'status_changed' | 'severity_changed' | 'assignee_changed' | 'note_added'`
- `alert_event_action`: `'trigger' | 'resolve'`

### 5.2 Key Constraints & Indexes

- **Atomic Alert Deduplication (Partial Unique Index):**
  ```sql
  CREATE UNIQUE INDEX incidents_open_dedup_key_uidx
    ON incidents (service_id, dedup_key)
    WHERE status <> 'resolved' AND dedup_key IS NOT NULL;
  ```
  Combined with workspace-scoped `pg_advisory_xact_lock`, concurrent webhooks with the same `(service_id, dedup_key)` atomically group into a single open incident, increment `alert_count`, and escalate severity if a higher severity alert arrives. Once resolved, subsequent alerts with the same `dedup_key` cleanly open a new incident.
- **Sequential Incident Numbers:** Unique index on `(workspace_id, incident_number)`.
- **JSONB Alert Payload Search:** GIN index `alerts_payload_gin_idx` using `jsonb_path_ops`.
- **Queue & Rollup Indexes:** `(workspace_id, status, severity, triggered_at)`, `(service_id, status)`, `(incident_id, received_at)`, and `(incident_id, created_at)`.
