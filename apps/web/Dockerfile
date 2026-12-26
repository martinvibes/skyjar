# The site, for `docker compose up`. Build it from the root of the repository.
FROM node:22-bookworm-slim
WORKDIR /app
COPY .npmrc package.json package-lock.json tsconfig.base.json ./
COPY packages/sdk/package.json packages/sdk/
COPY apps/web/package.json apps/web/
RUN npm ci -w @skyjar/web -w @skyjar/sdk --include-workspace-root
COPY packages/sdk packages/sdk
COPY --chown=node:node apps/web apps/web
RUN chown node:node apps/web
USER node
EXPOSE 3000
# Built on the first start and not before, because a site is made for one
# contract, and the contract of this copy does not exist until then.
CMD ["sh", "-c", "test -d apps/web/.next/standalone || NEXT_PUBLIC_SKYJAR_DEPLOYMENT=$(cat /data/deployment.json) npm run build && npm start"]
