# syntax=docker/dockerfile:1

###############################################
# Stage 1: Build the React client (Vite)
###############################################
ARG NODE_VERSION=20-alpine
FROM node:${NODE_VERSION} AS client-build

WORKDIR /app/client
COPY client/package*.json ./
RUN npm install -g npm@11.6.1
RUN npm i --no-audit --no-fund
COPY client/ ./
RUN npm run build

###############################################
# Stage 2: Install server deps (production)
###############################################
FROM node:${NODE_VERSION} AS server-deps

WORKDIR /app/server
COPY server/package*.json ./
RUN npm i --omit=dev --no-audit --no-fund

###############################################
# Stage 3: Runtime image
###############################################
FROM node:${NODE_VERSION} AS runner
ENV NODE_ENV=production \
    PORT=3001
WORKDIR /app

# Copy server (code + prod node_modules)
COPY --from=server-deps /app/server /app/server
COPY server /app/server

# Copy built client assets into expected path
COPY --from=client-build /app/client/dist /app/client/dist

USER node
EXPOSE 3001
CMD ["node", "server/index.js"]
