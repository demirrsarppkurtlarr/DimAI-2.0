# DimAI API
FROM node:20-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
COPY packages/shared/package.json packages/shared/
COPY packages/ai-core/package.json packages/ai-core/
COPY apps/api/package.json apps/api/
RUN npm install --workspace=@dimai/shared --workspace=@dimai/ai-core --workspace=@dimai/api

FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build -w @dimai/shared && npm run build -w @dimai/ai-core && npm run build -w @dimai/api

FROM node:20-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV API_HOST=0.0.0.0
ENV PORT=4000
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages ./packages
COPY --from=build /app/apps/api ./apps/api
COPY --from=build /app/config ./config
EXPOSE 4000
CMD ["node", "apps/api/dist/server.js"]
