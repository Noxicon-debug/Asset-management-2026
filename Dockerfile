FROM node:22-slim AS base
WORKDIR /app

# Install dependencies (including dev) for building
FROM base AS deps
RUN apt-get update && apt-get install -y python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps

FROM deps AS production-deps
RUN npm prune --omit=dev --legacy-peer-deps --ignore-scripts

# Build the Next.js application
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# Production image, copy necessary files from builder
FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production

# Copy only the built output and runtime dependencies
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/scripts ./scripts
COPY --from=production-deps /app/node_modules ./node_modules
RUN mkdir -p /app/public/uploads /mnt/hybrid-nas/projects

# Optionally drop privileges (uncomment if desired)
# RUN groupadd -r nodejs && useradd -r -g nodejs nextjs
# USER nextjs

EXPOSE 3000
CMD ["npm", "run", "start"]
