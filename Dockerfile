FROM node:24-alpine
WORKDIR /app
COPY package.json ./
COPY server ./server
RUN mkdir -p /app/server/data && chown -R node:node /app/server/data
ENV HOST=0.0.0.0 PORT=8787
EXPOSE 8787
USER node
CMD ["node", "server/index.mjs"]
