# Flarewatch

**Flarewatch** is a full-stack **Incident Management & On-Call Platform** built with Node.js, Fastify, PostgreSQL 16, Drizzle ORM, Redis/BullMQ, and TanStack React.

## Architecture & Tech Stack

- **Monorepo:** `pnpm` 10 workspaces + Turborepo
- **Backend (`apps/api`):** Node.js >= 22, strict TypeScript, Fastify (`fastify-type-provider-zod`), Pino structured logging, OpenAPI 3.1 + Scalar docs (`/docs`), graceful shutdown, `/healthz` & `/readyz`
- **Worker (`apps/worker`):** Standalone Node.js process for Redis 7 + BullMQ escalation & notification queues and Redis Pub/Sub event broadcasting (Phase 2)
- **Frontend (`apps/web`):** Vite, React, TypeScript, TanStack Router (file-based routes + Zod-validated URL search params), TanStack Query, TanStack Table, TanStack Form, and Tailwind CSS
- **Database (`packages/db`):** PostgreSQL 16 + Drizzle ORM with versioned SQL migrations, partial unique indexes for atomic active-incident deduplication, GIN indexes on `JSONB` alert payloads, and idempotent demo seeding
- **Shared Contracts (`packages/contracts`):** Shared Zod schemas, domain enums, RBAC hierarchy helpers, incident state machine transitions, error codes, and DTOs
- **Shared Config (`packages/config`):** Shared strict TypeScript and ESLint flat configs (including `@tanstack/eslint-plugin-query`)
- **Local Infra, Full Stack Docker & CI:** `docker-compose.dev.yml` (`postgres`, `redis`, `mailpit`), `docker-compose.yml` (full deployment with one-shot `migrate` service, dependency readiness checks, and Nginx web proxy), and `.github/workflows/ci.yml`

## Monorepo Layout

```text
flarewatch/
├── apps/
│   ├── api/                 # Fastify HTTP API (modules/<domain>/{routes,service,repository}.ts)
│   ├── web/                 # Vite + React + TanStack frontend
│   └── worker/              # Standalone BullMQ + Redis Pub/Sub worker scaffold
├── packages/
│   ├── config/              # Shared TypeScript & ESLint configurations
│   ├── contracts/           # Shared Zod schemas, enums, RBAC, state machine & error codes
│   └── db/                  # Drizzle ORM schema, SQL migrations, client & seed script
├── docs/
│   ├── architecture.md      # System architecture & Phase 1 PostgreSQL schema specification
│   └── adr/                 # Architecture Decision Records
├── docker-compose.dev.yml   # Local Postgres 16, Redis 7, and Mailpit
├── docker-compose.yml       # Full production-style Compose stack with migrations
└── .github/workflows/ci.yml # CI pipeline with real Postgres, Redis, and Docker smoke test
```

## Getting Started

### Prerequisites

- Node.js `>= 22`
- `pnpm` `10.x` (matches `packageManager` in `package.json`)
- Docker (for PostgreSQL 16, Redis 7, and Mailpit)

### Local Development Setup

```bash
# 1. Copy environment defaults
cp .env.example .env

# 2. Install dependencies
pnpm install

# 3. Start local PostgreSQL 16, Redis 7, and Mailpit
pnpm infra:up

# 4. Apply versioned database migrations
pnpm db:migrate

# 5. (Optional) Seed demo workspace, users, services, and sample incidents
pnpm db:seed

# 6. Start all apps in development mode
pnpm dev
```

If default local ports (`5432`, `6379`, `1025`, `8025`) are already in use on your machine, override `POSTGRES_PORT`, `REDIS_PORT`, `MAILPIT_SMTP_PORT`, `MAILPIT_UI_PORT`, `DATABASE_URL`, and `REDIS_URL` in `.env`.

Default local endpoints:

- **Web App:** `http://localhost:5173`
- **API Server:** `http://localhost:3001`
- **API Docs (Scalar / OpenAPI):** `http://localhost:3001/docs`
- **Mailpit UI:** `http://localhost:8025`

Seeded demo accounts (after `pnpm db:seed`):

- Owner: `alex@acme.dev` / `flarewatch-demo-password`
- Admin: `morgan@acme.dev` / `flarewatch-demo-password`
- Responder: `sam@acme.dev` / `flarewatch-demo-password`
- Viewer: `jordan@acme.dev` / `flarewatch-demo-password`
- Demo Checkout API webhook key: `flw_dev_checkout_0000000000000001`

### Full Docker Deployment

Build and start the complete stack (PostgreSQL, Redis, Mailpit, one-shot `migrate`, API, Worker, and Nginx Web Proxy):

```bash
WEB_ORIGIN=http://localhost:8080 docker compose -f docker-compose.yml up --build -d --wait
```

To avoid port collisions with other local stacks, pass explicit host ports and `COMPOSE_PROJECT_NAME`:

```bash
COMPOSE_PROJECT_NAME=flarewatch-prod \
API_PORT=3201 WEB_PORT=8280 MAILPIT_UI_PORT=8225 \
WEB_ORIGIN=http://localhost:8280 \
docker compose -f docker-compose.yml up --build -d --wait
```

To enable the **Sign in as Alex Rivera** demo button and load sample services and
incidents, seed the running Docker database:

```bash
docker compose -f docker-compose.yml run --rm migrate pnpm db:seed
```

Use the same `COMPOSE_PROJECT_NAME` and database settings as your deployment when
running this command. Migrations create the schema; demo accounts are added only
by the optional seed command.

The one-shot `migrate` service waits for PostgreSQL health, applies pending Drizzle migrations, and exits with code `0`. `api` and `worker` start only after `migrate` completes successfully. Re-running the deployment command applies any new migrations while preserving existing PostgreSQL and Redis volumes (`flarewatch_pg_data`, `flarewatch_redis_data`).

The API container healthcheck probes `/readyz` (checking PostgreSQL and Redis connectivity), while `/healthz` serves as a lightweight liveness probe.

To inspect migration logs:

```bash
docker compose -f docker-compose.yml logs migrate
```

For multi-host deployments, serialize migrations in your deployment orchestrator; Compose coordinates startup order only within a single project.

### Common Commands

```bash
pnpm build       # Build all packages and applications via Turborepo
pnpm typecheck   # Run TypeScript checks across the workspace
pnpm lint        # Run ESLint across the workspace
pnpm test        # Run Vitest unit & PostgreSQL integration suites
pnpm db:generate # Generate versioned SQL migrations from Drizzle schema changes
pnpm db:migrate  # Apply pending Drizzle migrations
pnpm db:seed     # Seed idempotent demo workspace & sample incidents
pnpm infra:up    # Start local dev Postgres, Redis, and Mailpit
pnpm infra:down  # Stop local dev infrastructure containers
```

To run the full PostgreSQL integration suite locally, ensure `DATABASE_URL` points to a migrated Postgres 16 database before running `pnpm test`.

## Implemented Scope (Phase 1 Core Incident Engine)

- **Authentication & Sessions:** Signup, signin, signout, session introspection (`/v1/auth/me`), Argon2id password hashing, and SHA-256 hashed HTTP-only cookie sessions backed by PostgreSQL.
- **Workspaces & RBAC:** Multi-tenant workspace isolation, workspace creation and switching, and `owner` > `admin` > `responder` > `viewer` role enforcement.
- **Services & Scoped Integration Keys:** Service catalog CRUD (`GET`/`POST`/`PATCH`/`DELETE /v1/services`), hashed revocable webhook integration keys (`flw_live_...`) shown raw once on creation, and per-service open incident / active key counts.
- **Alert Ingestion & Deduplication:** Public scoped webhook endpoint (`POST /v1/ingest/:integrationKey`) supporting `trigger` and `resolve` actions, atomic active-incident deduplication (advisory lock + partial unique index), severity escalation, auto-resolution, and built-in Alert Simulator (`POST /v1/simulator/fire`).
- **Incident Queue & War Room:** Validated URL filters (`status`, `severity`, `serviceId`, `search`), sorting (`sortBy`, `sortDir`), pagination, manual incident declaration, strict lifecycle state machine transitions (`triggered` -> `acknowledged` -> `investigating` -> `mitigated` -> `resolved` + reopen), MTTA/MTTR timestamps (`acknowledgedAt`, `resolvedAt`), severity/assignee controls, attached alert JSON inspector, and append-only audit timeline + responder notes.

See [`docs/architecture.md`](./docs/architecture.md) and [`docs/adr/0001-monorepo-and-stack.md`](./docs/adr/0001-monorepo-and-stack.md) for detailed design documentation.

## License

Licensed under the [MIT License](./LICENSE).
