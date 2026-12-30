FROM node:22-alpine
WORKDIR /app
COPY src ./src
USER node
EXPOSE 8080
HEALTHCHECK CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
CMD ["node", "--max-old-space-size=32", "src/server.mjs"]
