"""Top-level URL configuration for Spotroute.

* ``/api/*``  -- JSON API (DRF-style handlers in :mod:`routing.urls`)
* ``/*``      -- Static assets + SPA fallback.  Anything that isn't a static
  file gets served as ``index.html`` so the React app can handle routing on a
  hard refresh.
"""

from django.conf import settings
from django.conf.urls.static import static
from django.contrib.staticfiles.urls import staticfiles_urlpatterns
from django.urls import include, path

from routing import frontend as spa_urls

urlpatterns = [
    path("api/", include("routing.urls")),
    path("", include(spa_urls)),
]

if settings.DEBUG:
    urlpatterns += staticfiles_urlpatterns()
    urlpatterns += static(settings.STATIC_URL, document_root=settings.STATIC_ROOT)
