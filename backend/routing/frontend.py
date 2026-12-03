"""Serve the Vite-built SPA from Django in production.

In development we run Vite on :5173 with a proxy to :8000; in production we
ship the built assets into ``backend/static/`` and let Django host them.

The catch-all ``spa`` view returns ``index.html`` for any non-API route so the
React Router (or path-based reload) keeps working on a hard refresh.
"""

from __future__ import annotations

import os
from pathlib import Path

from django.http import FileResponse, Http404, HttpResponse
from django.urls import re_path
from django.views.decorators.csrf import csrf_exempt
from django.views.static import serve


STATIC_ROOT = Path(__file__).resolve().parent.parent / "static"


def _index_path() -> Path:
    return STATIC_ROOT / "index.html"


@csrf_exempt
def spa(request, path: str = ""):
    """Serve static assets from ``STATIC_ROOT`` when they exist, otherwise
    return ``index.html`` so the SPA can take over routing."""
    if path:
        candidate = STATIC_ROOT / path
        if candidate.is_file():
            return serve(request, path, document_root=str(STATIC_ROOT))
    index = _index_path()
    if not index.exists():
        return HttpResponse(
            "<h1>Spotroute backend is running</h1>"
            "<p>The React frontend has not been built yet. "
            "Run <code>cd frontend && npm install && npm run build</code> in development, "
            "or visit <code>/api/health/</code> for an API-only check.</p>",
            content_type="text/html",
        )
    return FileResponse(open(index, "rb"), content_type="text/html")


urlpatterns = [
    re_path(r"^(?P<path>.*)$", spa),
]
