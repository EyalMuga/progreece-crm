FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY server.mjs ./
ENV DATA_DIR=/app/data PORT=3100
VOLUME ["/app/data"]
EXPOSE 3100
HEALTHCHECK --interval=60s --timeout=5s CMD wget -qO- http://localhost:3100/health || exit 1
CMD ["node", "server.mjs"]
