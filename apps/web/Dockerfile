# The site, for `docker compose up`. Build it from the root of the repository.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY .npmrc package.json package-lock.json tsconfig.base.json ./
COPY packages/sdk/package.json packages/sdk/
COPY apps/web/package.json apps/web/
RUN npm ci -w @skyjar/web -w @skyjar/sdk --include-workspace-root
COPY packages/sdk packages/sdk
COPY apps/web apps/web
# Both are fixed when the site is built.
ARG SKYJAR_API_URL
ARG NEXT_PUBLIC_SITE_URL
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build /app/apps/web/.next/standalone ./
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
