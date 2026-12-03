# syntax=docker/dockerfile:1.6
# Multi-stage build for Spotroute:
#   Stage 1 (node)   - builds the React SPA into ../backend/static
#   Stage 2 (python) - installs Python deps, copies the SPA, runs gunicorn
#
# Build from the project root:  docker build -t spotroute .
# Run:                          docker run -p 8000:8000 --env-file .env spotroute

# ------------------------------------------------------------------ Stage 1
FROM node:20-alpine AS frontend
WORKDIR /app

# Install JS deps separately to maximize layer cache hit rate.
COPY frontend/package.json frontend/package-lock.json* ./frontend/
RUN npm install --prefix frontend --no-audit --no-fund

# Build the SPA.  Output land in /app/backend/static thanks to vite.config.ts.
COPY frontend ./frontend
RUN npm run build --prefix frontend


# ------------------------------------------------------------------ Stage 2
FROM python:3.11-slim AS backend

# System deps for psycopg / pillow; slim image otherwise.
RUN apt-get update \
 && apt-get install -y --no-install-recommends build-essential libpq-dev curl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    DJANGO_SETTINGS_MODULE=spotroute.settings_prod \
    PORT=8000

WORKDIR /srv/spots

COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY backend ./backend

# Pull the built React assets from Stage 1.
COPY --from=frontend /app/backend/static ./backend/static

# Tiny smoke test - fail fast if the image is broken.
RUN python backend/manage.py check && python backend/test_risk.py

# Run as non-root for safety.
RUN useradd --create-home appuser && chown -R appuser:appuser /srv/spots
USER appuser

EXPOSE 8000

# Migrate, collectstatic, then launch gunicorn.  `--forwarded-allow-ips="*"`
# is required so the X-Forwarded-* headers from nginx/proxies are respected.
CMD bash -c "cd backend && python manage.py migrate --noinput && python manage.py collectstatic --noinput && gunicorn spotroute.wsgi:application --bind 0.0.0.0:${PORT:-8000} --workers 3 --forwarded-allow-ips='*' --access-logfile -"
