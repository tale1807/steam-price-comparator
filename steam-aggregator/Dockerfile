# syntax=docker/dockerfile:1

# Two shippable images from one file, selected with `--target`:
#
#   web    — the Next.js server, built from `output: 'standalone'`. Small.
#   worker — the node-cron scheduler, and the thing that runs migrations.
#
# They differ because the scheduler runs `src/scripts/cron.ts` through ts-node,
# and standalone output deliberately contains neither `src/` nor ts-node. Rather
# than fatten the web image to suit the worker, they part ways at the last stage.

FROM node:20-alpine AS base
# Prisma's query engine is a native binary and wants both of these on Alpine.
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app

# ---- dependencies -----------------------------------------------------------
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

# ---- build ------------------------------------------------------------------
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Must precede `next build` — the build imports @prisma/client, and without a
# generated client it fails rather than warns.
RUN npx prisma generate
# No DATABASE_URL here on purpose: every route is server-rendered on demand, so
# nothing queries the database during the build, and PrismaClient doesn't read
# the URL until it first connects. Verified by building with no env at all.
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# ---- web --------------------------------------------------------------------
FROM base AS web
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
RUN addgroup -g 1001 -S nodejs && adduser -S nextjs -u 1001

# standalone omits .next/static by design (it expects a CDN to serve it); nginx
# here just proxies, so the node server serves it and the copy is required.
# There is no `public/` dir in this project — all imagery is remote (Steam CDN
# header images), so nothing would go in it.
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000
ENV PORT=3000 HOSTNAME=0.0.0.0
CMD ["node", "server.js"]

# ---- worker -----------------------------------------------------------------
# Full node_modules (ts-node, prisma CLI) plus src. Also the image that applies
# migrations, since the web image has no prisma CLI to do it with.
FROM base AS worker
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate
CMD ["npm", "run", "cron"]
