FROM node:22-slim AS build
RUN corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile=false
ARG APP_VERSION
RUN pnpm --filter @astra/screen build && pnpm --filter @astra/mobile build

FROM node:22-slim
RUN corepack enable
WORKDIR /app
COPY --from=build /app /app
ENV PORT=8080 DATA_DIR=/data
VOLUME /data
EXPOSE 8080
CMD ["pnpm", "--filter", "@astra/server", "start"]
