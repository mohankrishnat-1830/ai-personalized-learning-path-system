# Multi-stage production Dockerfile for CognifyPath (React SPA + Flask REST/WS API)
FROM node:22-slim AS frontend-builder
WORKDIR /app
COPY package.json ./
RUN npm install --no-audit --no-fund
COPY index.html tsconfig.json vite.config.ts ./
COPY src ./src
RUN npm run build

FROM python:3.12-slim AS runtime
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    FLASK_ENV=production \
    FLASK_PORT=5000

RUN apt-get update && apt-get install -y --no-install-recommends \
    nodejs \
    gcc \
    g++ \
    && rm -rf /var/lib/apt/lists/*

COPY backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir -r ./backend/requirements.txt

COPY backend ./backend
COPY ml_models ./ml_models
COPY --from=frontend-builder /app/dist ./dist
COPY --from=frontend-builder /app/node_modules/.bin/esbuild /usr/local/bin/esbuild

EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:5000/api/v1/health')" || exit 1

WORKDIR /app/backend
CMD ["python", "run.py"]
