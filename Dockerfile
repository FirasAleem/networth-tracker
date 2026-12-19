# ---- Build stage: compile the React frontend ----
FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---- Runtime stage: only what's needed to serve ----
FROM node:22-alpine
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=2307
ENV DB_PATH=/app/data/networth.db

# Install only production dependencies (express, multer; sqlite via built-in node:sqlite)
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy the built frontend, server code and seed CSVs
COPY --from=builder /app/dist ./dist
COPY server ./server
COPY seed ./seed

# Not root: Tailscale then only lets the app read from its socket, not change settings.
# The mounted data/ must be writable by uid 1000.
USER node

EXPOSE 2307
CMD ["node", "server/index.js"]
