# The web wall runs on one HTTP origin. Desktop launchers, browser profiles,
# test artifacts and environment files never enter the image.
FROM node:22-bookworm-slim AS packages
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-fund --no-audit

FROM packages AS build
ENV NEXT_TELEMETRY_DISABLED=1
COPY next.config.ts tsconfig.json ./
COPY public ./public
COPY src ./src
COPY scripts/family ./scripts/family
COPY scripts/traffic/controls.ts scripts/traffic/pace.ts ./scripts/traffic/
RUN npm run build:family
# Discard the compile cache. Only the small runtime cache can write to /tmp.
RUN npm prune --omit=dev --no-fund --no-audit \
 && mv .next/cache /tmp/next-build-cache \
 && ln -s /tmp/asheville-next-cache .next/cache

FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends chromium ca-certificates fonts-liberation && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 AVL_IN_CONTAINER=1 PORT=80
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/public ./public
COPY --from=build /app/.next ./.next
COPY --from=build /app/.family ./.family
USER node
EXPOSE 80
CMD ["node", ".family/server.cjs"]
