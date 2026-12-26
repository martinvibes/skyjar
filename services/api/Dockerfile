# The API. Build it from the root of the repository, because it shares
# packages/sdk with the site:
#
#   docker build -f services/api/Dockerfile .
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY .npmrc package.json package-lock.json ./
COPY packages/sdk/package.json packages/sdk/
COPY services/api/package.json services/api/
RUN npm ci --omit=dev -w @skyjar/api -w @skyjar/sdk --include-workspace-root
COPY packages/sdk packages/sdk
COPY services/api services/api
COPY scripts scripts
RUN mkdir /data && chown node:node /data
USER node
ENV SKYJAR_DB=/data/api.sqlite
EXPOSE 8788
# Node still calls its own SQLite experimental.
CMD ["node", "--disable-warning=ExperimentalWarning", "--import", "tsx", "services/api/src/index.ts"]
