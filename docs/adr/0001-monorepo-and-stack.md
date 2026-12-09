# ADR 0001: Monorepo Structure & Core Technology Stack

- **Status:** Accepted
- **Date:** 2026-12-09

## Context

Flarewatch is a full-stack Incident Management & On-Call Platform requiring strong end-to-end type safety across its HTTP API, background worker, PostgreSQL persistence layer, and React frontend, while remaining straightforward to run locally and deploy reproducibly via Docker Compose.

## Decision

1. **Monorepo (`pnpm` 10 workspaces + Turborepo):** Share Zod contracts (`@flarewatch/contracts`), Drizzle database layer (`@flarewatch/db`), and compiler/linter configs (`@flarewatch/config`) across `apps/api`, `apps/worker`, and `apps/web` with task caching and deterministic builds.
2. **Backend (`Fastify` + `fastify-type-provider-zod` + `Pino`):** Fastify provides high throughput, structured Pino JSON logging, strict route/service/repository separation, and OpenAPI 3.1 schema generation from Zod served via Scalar (`/docs`).
3. **Database (`PostgreSQL 16` + `Drizzle ORM`):** Drizzle provides SQL-first schema modeling with native support for PostgreSQL partial unique indexes (atomic active-incident deduplication) and `JSONB` GIN indexes for arbitrary monitoring payloads.
4. **Background Processing (`Redis 7` + `BullMQ`):** A dedicated `apps/worker` process isolates background queue execution from HTTP request latency and prepares the queue and Pub/Sub topology for escalations and notifications.
5. **Frontend (`Vite` + `React` + `TanStack Router / Query / Table / Form` + `Tailwind CSS`):** File-based type-safe routing with Zod-validated URL search parameters (filters, sorting, pagination), optimistic mutations, and clean loading/error/empty states.
6. **Authentication (Cookie Sessions + Argon2id + Scoped Integration Keys):** Self-contained PostgreSQL-backed HTTP-only cookie sessions with SHA-256 token hashing and Argon2id password hashes avoid external auth lock-in while allowing immediate revocation and strict workspace RBAC.

## Consequences

- Shared contracts prevent API/UI schema drift across ingestion, incident management, and forms.
- Running PostgreSQL 16 and Redis 7 in both local development (`docker-compose.dev.yml`) and CI (`.github/workflows/ci.yml`) validates real database constraints, partial unique indexes, and concurrency behavior rather than mocks.
