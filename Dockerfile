# syntax=docker/dockerfile:1.6

###############################################
# Stage 1: Build the React client (on BUILDPLATFORM)
###############################################
FROM --platform=$BUILDPLATFORM node:20-bookworm-slim AS client-build

WORKDIR /app/client

# Use only package.json so npm resolves correct native binaries for BUILDPLATFORM (avoids cross-arch lockfile issues)
COPY client/package.json ./

RUN npm install --no-audit --no-fund

# Copy the rest of the client source
COPY client/ ./

# (Optional) sanity: print platform/arch inside this stage
# RUN node -p "process.platform + ' ' + process.arch"

# Build static assets (no arch dependency)
RUN npm run build

###############################################
# Stage 2: Install server deps (on TARGETPLATFORM)
###############################################
FROM --platform=$TARGETPLATFORM node:20-bookworm-slim AS server-deps

WORKDIR /app/server

# Server has no native deps; lockfile not strictly required. If you want to keep it, copy package-lock.json too.
COPY server/package.json ./

RUN npm install --omit=dev --no-audit --no-fund

COPY server/ ./

###############################################
# Stage 3: Runtime image (on TARGETPLATFORM)
###############################################
FROM --platform=$TARGETPLATFORM node:20-bookworm-slim AS runner
ENV NODE_ENV=production \
    PORT=3001

    WORKDIR /app

# Copy server code + prod node_modules
COPY --from=server-deps /app/server /app/server

# Copy prebuilt client assets
COPY --from=client-build /app/client/dist /app/client/dist

USER node

EXPOSE 3001

CMD ["node", "server/index.js"]