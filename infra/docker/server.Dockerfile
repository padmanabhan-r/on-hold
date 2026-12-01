# The call server's image (call-engine task 17). Built by `cdk deploy` from the
# repository root, for ARM64 (an EC2 Graviton instance). Node 24 runs the server's
# TypeScript directly; the web app's live build is served by the same process,
# so the page, its cookie and its calls share one origin.
FROM node:24-bookworm-slim
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.33.2 --activate

# Dependencies first, so a code change doesn't reinstall them.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/menu-map/package.json packages/menu-map/
COPY packages/protocol/package.json packages/protocol/
RUN pnpm install --frozen-lockfile

COPY packages packages
COPY apps/server apps/server
COPY apps/web apps/web
RUN pnpm --filter @on-hold/web build:live && chown -R node:node apps/server

USER node
ENV NODE_ENV=production
EXPOSE 8787
CMD ["node", "apps/server/src/index.ts"]
