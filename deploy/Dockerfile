# Imagem única do monorepo; o serviço é escolhido por APP (api | mcp | collab | worker)
FROM node:22-bookworm-slim AS base
RUN corepack enable && npm i -g pnpm@10
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile
ARG APP=api
ENV APP=${APP} NODE_ENV=production
RUN if [ "$APP" = "worker" ]; then npx playwright install --with-deps chromium; fi
CMD ["sh", "-c", "pnpm --filter @docbase/$APP start"]
