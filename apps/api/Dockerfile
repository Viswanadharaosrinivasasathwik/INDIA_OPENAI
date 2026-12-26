FROM node:22-alpine AS base
WORKDIR /app

# Install workspace dependencies
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/

RUN npm ci

# Copy source and Prisma schema
COPY packages/shared ./packages/shared
COPY apps/api ./apps/api

# Generate Prisma client and compile TypeScript
RUN npm run db:generate --workspace=@krikbuzz/api
RUN npm run build --workspace=@krikbuzz/shared
RUN npm run build --workspace=@krikbuzz/api

ENV NODE_ENV=production
EXPOSE 4000

CMD ["sh", "-c", "npm run db:push --workspace=@krikbuzz/api && npm run db:seed --workspace=@krikbuzz/api && node apps/api/dist/server.js"]
