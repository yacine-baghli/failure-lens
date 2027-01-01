FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html tsconfig.json tsconfig.server.json vite.config.ts ./
COPY public/ ./public/
COPY shared/ ./shared/
COPY src/ ./src/
COPY server/ ./server/
RUN npm run build

FROM node:24-bookworm-slim AS app
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=build --chown=node:node /app/dist/ ./dist/
USER node
EXPOSE 8080
CMD ["node", "dist/server/index.js"]
