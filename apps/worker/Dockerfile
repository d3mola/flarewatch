# syntax=docker/dockerfile:1

FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV COREPACK_HOME="/pnpm/corepack"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@10.34.9 --activate
WORKDIR /app

FROM base AS builder
RUN apk add --no-cache python3 make g++
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json ./
COPY packages/config/package.json packages/config/
COPY packages/contracts/package.json packages/contracts/
COPY packages/db/package.json packages/db/
COPY apps/worker/package.json apps/worker/
RUN pnpm install --frozen-lockfile --filter @flarewatch/worker...
COPY packages/config packages/config
COPY packages/contracts packages/contracts
COPY packages/db packages/db
COPY apps/worker apps/worker
RUN pnpm --filter @flarewatch/contracts build \
  && pnpm --filter @flarewatch/db build \
  && pnpm --filter @flarewatch/worker build
RUN pnpm --filter @flarewatch/worker deploy --prod --legacy /prod/worker

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder --chown=node:node /prod/worker ./
USER node
CMD ["node", "dist/index.js"]
