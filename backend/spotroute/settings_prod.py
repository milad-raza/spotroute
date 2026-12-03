"""Production settings for Spotroute.

Activated by setting ``DJANGO_SETTINGS_MODULE=spotroute.settings_prod`` or by
``manage.py`` reading ``DJANGO_ENV=production``.  Reads everything from env
vars so the same image can be deployed to Oracle, Render, Railway, or Fly.io
without code changes.

Required env vars in production:

    DJANGO_SECRET_KEY   long random string (50+ chars)
    DJANGO_DEBUG        "0" or "1"
    DJANGO_ALLOWED_HOSTS  comma-separated hostnames, e.g. "trucks.example.com"
    DATABASE_URL         optional; defaults to local SQLite

Optional env vars:

    DJANGO_CORS_ALLOW_ALL  "0" or "1" (default 0)
    DJANGO_CORS_ALLOWED_ORIGINS  comma-separated origins, e.g. "https://trucks.example.com"
    TRUSTED_PROXIES        comma-separated CIDR ranges (default "127.0.0.1,::1")
    PORT                   bind port for runserver/gunicorn (default 8000)
"""

from __future__ import annotations

import os
from pathlib import Path
from urllib.parse import urlparse

from .settings import *  # noqa: F401,F403  - base + override below

BASE_DIR = Path(__file__).resolve().parent.parent


# ---------------------------------------------------------------------------
# Security
# ---------------------------------------------------------------------------

SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY") or "insecure-dev-key-change-me"
DEBUG = os.environ.get("DJANGO_DEBUG", "0") == "1"

ALLOWED_HOSTS = [
    h.strip()
    for h in os.environ.get("DJANGO_ALLOWED_HOSTS", "*").split(",")
    if h.strip()
] or ["*"]

_trusted = os.environ.get("TRUSTED_PROXIES", "127.0.0.1,::1")
TRUSTED_PROXIES = [p.strip() for p in _trusted.split(",") if p.strip()]

# ---------------------------------------------------------------------------
# CORS
# ---------------------------------------------------------------------------

if os.environ.get("DJANGO_CORS_ALLOW_ALL", "1") == "1":
    CORS_ALLOW_ALL_ORIGINS = True
else:
    origins = [
        o.strip()
        for o in os.environ.get("DJANGO_CORS_ALLOWED_ORIGINS", "").split(",")
        if o.strip()
    ]
    CORS_ALLOWED_ORIGINS = origins

# ---------------------------------------------------------------------------
# HTTPS hardening (only when explicitly enabled, e.g. when domain + TLS is set)
# ---------------------------------------------------------------------------

SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
ENABLE_SSL_REDIRECT = os.environ.get("DJANGO_SSL_REDIRECT", "0") == "1"
SECURE_SSL_REDIRECT = ENABLE_SSL_REDIRECT
SESSION_COOKIE_SECURE = ENABLE_SSL_REDIRECT
CSRF_COOKIE_SECURE = ENABLE_SSL_REDIRECT

# ---------------------------------------------------------------------------
# Database
# ---------------------------------------------------------------------------

_db_url = os.environ.get("DATABASE_URL")
if _db_url:
    parsed = urlparse(_db_url)
    if parsed.scheme.startswith("postgres"):
        DATABASES = {
            "default": {
                "ENGINE": "django.db.backends.postgresql",
                "NAME": (parsed.path or "/postgres").lstrip("/"),
                "USER": parsed.username or "",
                "PASSWORD": parsed.password or "",
                "HOST": parsed.hostname or "",
                "PORT": str(parsed.port or 5432),
            }
        }
    elif parsed.scheme.startswith("sqlite"):
        DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": parsed.path.lstrip("/") or "db.sqlite3"}}
    else:
        DATABASES = {
            "default": {
                "ENGINE": "django.db.backends.sqlite3",
                "NAME": BASE_DIR / "db.sqlite3",
            }
        }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",
        }
    }

# ---------------------------------------------------------------------------
# Static files
# ---------------------------------------------------------------------------

STATIC_ROOT = BASE_DIR / "static"
STATIC_URL = "/static/"

# WhiteNoise lets us serve the React bundle + leaflet CSS straight from Django
# without needing nginx.  Keep it simple for small deployments; for higher
# traffic, put nginx in front and skip WhiteNoise.
if os.environ.get("USE_WHITENOISE", "1") == "1":
    MIDDLEWARE = [  # noqa: F405
        "django.middleware.security.SecurityMiddleware",
        "whitenoise.middleware.WhiteNoiseMiddleware",
        "corsheaders.middleware.CorsMiddleware",
        "django.middleware.common.CommonMiddleware",
    ]
    STATICFILES_STORAGE = "whitenoise.storage.CompressedManifestStaticFilesStorage"
else:
    MIDDLEWARE = [  # noqa: F405
        "corsheaders.middleware.CorsMiddleware",
        "django.middleware.common.CommonMiddleware",
    ]

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "verbose": {
            "format": "%(asctime)s [%(levelname)s] %(name)s: %(message)s",
        }
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "formatter": "verbose",
        }
    },
    "root": {"handlers": ["console"], "level": "INFO"},
}
