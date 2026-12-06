# ---------------------------------------------------------------
# CARTEX API container
#
# Multi-stage build:
#   stage 1 "build": installs everything and compiles TypeScript.
#   stage 2 "run"  : copies ONLY the compiled JS + production deps.
# Compilers, dev tools and source files never reach the running
# image, which keeps it small and gives attackers less to work with.
# ---------------------------------------------------------------

# ---- Stage 1: build ----
FROM node:22-alpine AS build
WORKDIR /app

# Copy package files first so Docker can cache the install step.
# `npm ci` installs EXACTLY what's in package-lock.json (reproducible).
COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# ---- Stage 2: run ----
FROM node:22-alpine AS run
ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build /app/dist ./dist

# Folder for the SQLite database. docker-compose mounts a persistent volume
# here; it must belong to the unprivileged "node" user.
RUN mkdir -p /data && chown node:node /data
ENV DATA_DIR=/data

# Never run as root. The official Node image ships a "node" user.
USER node

EXPOSE 3000

# Docker uses this to decide whether the container is healthy.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "dist/server.js"]
