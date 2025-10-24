# WebShell MVP container image
FROM node:22-slim

ENV NODE_ENV=production
WORKDIR /app

# Install dependencies first (leverage Docker layer cache)
COPY package*.json ./
RUN npm ci --only=production || npm install --omit=dev

# Copy source
COPY backend ./backend
COPY frontend ./frontend

EXPOSE 8080
CMD ["node", "backend/server.js"]

