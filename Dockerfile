FROM node:22-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
FROM node:22-bookworm-slim AS education-worker
WORKDIR /app
COPY deploy/education-worker/package.json deploy/education-worker/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY deploy/education-worker.mjs deploy/supabase-ca.crt ./
ENV NODE_ENV=production
USER node
CMD ["node", "education-worker.mjs"]
FROM dependencies AS build
WORKDIR /app
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build
FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=8080
RUN groupadd --system --gid 1001 nodejs && useradd --system --uid 1001 --gid nodejs nextjs
COPY --from=build --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=build --chown=nextjs:nodejs /app/public ./public
COPY --from=build --chown=nextjs:nodejs /app/deploy/cleanup.mjs ./deploy/cleanup.mjs
USER nextjs
EXPOSE 8080
CMD ["node","server.js"]
