FROM node:24-alpine
WORKDIR /app
COPY src ./src
USER node
EXPOSE 8080
HEALTHCHECK --start-period=10s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
CMD ["node", "--max-old-space-size=48", "src/server.mjs"]
