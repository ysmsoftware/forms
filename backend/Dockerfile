# ─── Stage 1: Build ───────────────────────────────────────────────────────────
FROM node:20-alpine AS builder

WORKDIR /app

# Install dependencies first (better layer caching)
COPY package*.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./prisma.config.ts

RUN npm ci
RUN npx prisma generate

# Copy the rest of source and compile TypeScript
COPY . .
RUN npm run build
RUN npm prune --omit=dev

# ─── Stage 2: Production image ────────────────────────────────────────────────
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/prisma ./prisma/


# Persistent storage for local file uploads
VOLUME ["/app/storage"]

EXPOSE 3005

CMD ["sh", "-c", "npx prisma migrate deploy && exec node dist/server.js"]
