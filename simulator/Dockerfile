FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
# Only Node is needed at runtime, including for the SQS initializer.
RUN npm ci --omit=dev && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /root/.npm
COPY src ./src
RUN install -d -o node -g node /app/data

USER node
CMD ["node", "src/main.js"]
