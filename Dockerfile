# Layer & Loop — site + CMS (TanStack Start SSR, nitro node-server)
# Build:  docker build -t layerandloop-web .
# Run:    docker compose up -d
#
# NOTE: the repo's vite.config.ts sets nitro output.dir = "dist" with
# serverDir = "dist/server", so the runtime copies dist/ (not .output/).
FROM node:22-alpine AS deps
WORKDIR /app
RUN apk add --no-cache libc6-compat
COPY package.json ./
RUN npm install -g npm@11 && npm install --no-audit --no-fund

FROM node:22-alpine AS build
WORKDIR /app
RUN apk add --no-cache libc6-compat
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NODE_ENV=production
# Vite bakes import.meta.env at BUILD time — the public Supabase vars must be
# present during the build or the client bundle gets undefined and the app
# shows the "This page didn't load" error boundary on every route.
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_PUBLISHABLE_KEY
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL
ENV VITE_SUPABASE_PUBLISHABLE_KEY=$VITE_SUPABASE_PUBLISHABLE_KEY
RUN npm install -g npm@11 && npm run build

FROM node:22-alpine AS runtime
WORKDIR /app
RUN apk add --no-cache libc6-compat
ENV NODE_ENV=production
ENV PORT=4000
ENV HOST=0.0.0.0
COPY --from=build /app/dist ./dist
EXPOSE 4000
# Supabase keys come from environment (compose file / systemd), never baked in
CMD ["node", "dist/server/index.mjs"]
