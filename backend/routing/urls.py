"""URL routes for the routing app."""

from django.urls import path

from . import views

urlpatterns = [
    path("geocode/", views.geocode, name="geocode"),
    path("corridor-weather/", views.corridor_weather, name="corridor-weather"),
    path("route/", views.plan_route, name="plan-route"),
    path("health/", views.health, name="health"),
]
