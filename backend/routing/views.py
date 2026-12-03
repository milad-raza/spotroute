"""Backend views for Spotroute.

Implements the weather-aware trucking routing API:
    * geocode            -- OSM Nominatim lookup
    * corridor-weather   -- 0-48h forecast samples along a polyline
    * route              -- full plan: 3 routes, weather sampling, risk, recommendation

External services used:
    * OSM Nominatim (geocoding)         https://nominatim.openstreetmap.org
    * OSRM public server (routing)      https://router.project-osrm.org
    * Open-Meteo (weather forecast)     https://api.open-meteo.com
None of these require an API key for the demo instance; production deployments
should swap to a hosted provider and cache aggressively.
"""

from __future__ import annotations

import json
import math
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any

import requests
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST

# ---------------------------------------------------------------------------
# Constants & helpers
# ---------------------------------------------------------------------------

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
OSRM_ROUTE_URL = "https://router.project-osrm.org/route/v1/driving"
OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"

# Cache geocoding lookups for a day.  Nominatim usage policy asks for <=1 rps
# and a descriptive User-Agent; we set both and back off on 429s.
_GEOCODE_CACHE: dict[str, tuple[float, list[dict[str, Any]]]] = {}
_GEOCODE_TTL = 24 * 3600
_USER_AGENT = "Spotroute/1.0 (weather-aware-truck-routing demo)"
_LAST_NOMINATIM_CALL = 0.0


def _nominatim_throttle() -> None:
    global _LAST_NOMINATIM_CALL
    elapsed = time.time() - _LAST_NOMINATIM_CALL
    if elapsed < 1.1:
        time.sleep(1.1 - elapsed)
    _LAST_NOMINATIM_CALL = time.time()


def _haversine_mi(a: tuple[float, float], b: tuple[float, float]) -> float:
    """Great-circle distance between two (lat, lon) points in miles."""
    lat1, lon1 = math.radians(a[0]), math.radians(a[1])
    lat2, lon2 = math.radians(b[0]), math.radians(b[1])
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2 * 3958.7613 * math.asin(math.sqrt(h))


def _interpolate_geojson(coords: list[list[float]], step_mi: float) -> list[tuple[float, float]]:
    """Return checkpoints (lat, lon) sampled roughly every ``step_mi`` miles.

    Coords are [lon, lat] pairs in standard GeoJSON order.  The first and last
    points are preserved exactly.  Intermediate points are spaced by great-circle
    distance along the polyline; this is close enough for weather sampling at
    the scale of a single truck trip.
    """
    if not coords:
        return []
    points = [(lat, lon) for lon, lat in coords]  # -> (lat, lon)
    out: list[tuple[float, float]] = [points[0]]
    acc = 0.0
    next_target = step_mi
    for prev, curr in zip(points, points[1:]):
        seg_dist = _haversine_mi(prev, curr)
        if seg_dist == 0:
            continue
        while acc + seg_dist >= next_target and next_target <= _haversine_mi(points[0], points[-1]):
            t = (next_target - acc) / seg_dist
            lat = prev[0] + (curr[0] - prev[0]) * t
            lon = prev[1] + (curr[1] - prev[1]) * t
            out.append((lat, lon))
            next_target += step_mi
        acc += seg_dist
    if out[-1] != points[-1]:
        out.append(points[-1])
    return out


# ---------------------------------------------------------------------------
# Risk classification
# ---------------------------------------------------------------------------

RISK_ORDER = ["Low", "Moderate", "High", "Severe", "No Travel"]
RISK_COLOR = {
    "Low": "#2ecc71",
    "Moderate": "#f1c40f",
    "High": "#e67e22",
    "Severe": "#e74c3c",
    "No Travel": "#7f1d1d",
}
RISK_RANK = {name: i for i, name in enumerate(RISK_ORDER)}


def _classify_precip(kind: str, rate: float) -> str:
    """Classify rain (in/hr) or snow (in/hr) into a risk level.

    Spec:
        Rain   <0.10 | 0.10-0.25 | 0.25-0.50 | 0.50-1.00 | >1.00
        Snow   <0.5  | 0.5-1.0   | 1.0-2.0   | 2.0-3.0   | >3.0
        Level: Low   | Moderate  | High      | Severe    | No Travel
    """
    if kind == "rain":
        if rate < 0.10: return "Low"
        if rate < 0.25: return "Moderate"
        if rate < 0.50: return "High"
        if rate < 1.00: return "Severe"
        return "No Travel"
    # snow
    if rate < 0.5: return "Low"
    if rate < 1.0: return "Moderate"
    if rate < 2.0: return "High"
    if rate < 3.0: return "Severe"
    return "No Travel"


def _classify_wind(mph: float) -> str:
    if mph < 25:
        return "Low"
    if mph < 35:
        return "Moderate"
    if mph < 45:
        return "High"
    if mph < 55:
        return "Severe"
    return "No Travel"


def _merge(a: str, b: str) -> str:
    return a if RISK_RANK[a] >= RISK_RANK[b] else b


def classify_checkpoint(
    wind_mph: float,
    rain_in_hr: float,
    snow_in_hr: float,
    load_lb: float,
) -> dict[str, str]:
    """Apply per-checkpoint classification, then apply load rules.

    Load rules:
      * >=55 mph wind  -> No Travel for any load
      * 45-54 mph wind + load > 30,000 lb -> No Travel
      * 35-44 mph wind + load > 40,000 lb -> Severe (escalation -- already
        ``High`` by default, but we bump it to ``Severe``).
    """
    wind_lvl = _classify_wind(wind_mph)
    rain_lvl = _classify_precip("rain", rain_in_hr)
    snow_lvl = _classify_precip("snow", snow_in_hr)
    base = _merge(_merge(wind_lvl, rain_lvl), snow_lvl)

    if wind_mph >= 55:
        final = "No Travel"
    elif 45 <= wind_mph < 55 and load_lb > 30_000:
        final = "No Travel"
    elif 35 <= wind_mph < 45 and load_lb > 40_000:
        final = "Severe"
    else:
        final = base

    return {"wind": wind_lvl, "rain": rain_lvl, "snow": snow_lvl, "overall": final}


# ---------------------------------------------------------------------------
# API endpoints
# ---------------------------------------------------------------------------


@require_GET
def health(_request):
    return JsonResponse({"status": "ok"})


@require_GET
def geocode(request):
    q = (request.GET.get("q") or "").strip()
    if not q:
        return JsonResponse({"error": "missing 'q' parameter"}, status=400)

    now = time.time()
    cached = _GEOCODE_CACHE.get(q.lower())
    if cached and now - cached[0] < _GEOCODE_TTL:
        return JsonResponse({"query": q, "results": cached[1]})

    _nominatim_throttle()
    try:
        resp = requests.get(
            NOMINATIM_URL,
            params={"q": q, "format": "json", "limit": 5, "addressdetails": 1},
            headers={"User-Agent": _USER_AGENT, "Accept-Language": "en"},
            timeout=20,
        )
    except requests.RequestException as exc:
        return JsonResponse({"error": f"upstream error: {exc}"}, status=502)

    if resp.status_code == 429:
        return JsonResponse({"error": "rate limited by geocoding service, please retry"}, status=429)

    try:
        data = resp.json()
    except ValueError:
        return JsonResponse({"error": "invalid response from geocoder"}, status=502)

    results = [
        {
            "display_name": item.get("display_name", ""),
            "lat": float(item["lat"]),
            "lon": float(item["lon"]),
        }
        for item in data
    ]
    _GEOCODE_CACHE[q.lower()] = (now, results)
    return JsonResponse({"query": q, "results": results})


@require_POST
@csrf_exempt
def plan_route(request):
    """Plan 3 truck routes with weather risk assessment and a recommendation."""
    try:
        payload = json.loads(request.body.decode("utf-8") or "{}")
    except json.JSONDecodeError:
        return JsonResponse({"error": "invalid JSON body"}, status=400)

    origin_query = payload.get("origin")
    destination_query = payload.get("destination")
    origin = payload.get("origin_coords")  # optional direct override {lat,lon}
    destination = payload.get("destination_coords")
    depart_at_iso = payload.get("depart_at")
    load_weight = float(payload.get("load_weight_lb") or 40_000)
    sample_step = float(payload.get("sample_step_mi") or 25)

    if sample_step not in (10, 25, 50):
        sample_step = 25

    if not depart_at_iso:
        return JsonResponse({"error": "depart_at is required (ISO 8601)"}, status=400)
    try:
        depart_at = datetime.fromisoformat(depart_at_iso.replace("Z", "+00:00"))
        if depart_at.tzinfo is None:
            depart_at = depart_at.replace(tzinfo=timezone.utc)
    except ValueError:
        return JsonResponse({"error": "depart_at must be ISO 8601"}, status=400)

    if not origin:
        origin = _geocode_one(origin_query)
        if origin is None:
            return JsonResponse({"error": f"could not geocode origin: {origin_query}"}, status=400)
    if not destination:
        destination = _geocode_one(destination_query)
        if destination is None:
            return JsonResponse({"error": f"could not geocode destination: {destination_query}"}, status=400)

    routes = _fetch_routes(origin, destination, alternatives=3)
    if not routes:
        return JsonResponse({"error": "routing service returned no routes"}, status=502)

    enriched: list[dict[str, Any]] = []
    for idx, route in enumerate(routes):
        coords = route["geometry"]["coordinates"]
        checkpoints = _interpolate_geojson(coords, sample_step)
        checkpoint_records, severe_mi, high_mi, risk_sum = _evaluate_route(
            checkpoints=checkpoints,
            depart_at=depart_at,
            load_weight_lb=load_weight,
            sample_step_mi=sample_step,
        )
        total_mi = route["distance_mi"]
        avg_risk = risk_sum / max(len(checkpoint_records), 1)
        enriched.append(
            {
                "id": idx,
                "label": f"Route {idx + 1}",
                "distance_mi": round(total_mi, 1),
                "duration_min": round(route["duration_min"], 1),
                "geometry": route["geometry"],
                "checkpoints": checkpoint_records,
                "summary": {
                    "severe_miles": round(severe_mi, 1),
                    "high_miles": round(high_mi, 1),
                    "no_travel_miles": round(
                        sum(c["distance_mi"] for c in checkpoint_records if c["risk"]["overall"] in ("Severe", "No Travel")
                            if c["risk"]["overall"] == "No Travel"),
                        1,
                    ),
                    "average_risk_score": round(avg_risk, 2),
                    "any_no_travel": any(c["risk"]["overall"] == "No Travel" for c in checkpoint_records),
                },
            }
        )

    # Recommendation: fewest severe miles, fewest high miles, lowest avg risk, shortest time
    def rank_key(r):
        s = r["summary"]
        # No Travel-bearing routes go last regardless of other metrics.
        notravel_penalty = 1 if s["any_no_travel"] else 0
        return (
            notravel_penalty,
            s["severe_miles"],
            s["high_miles"],
            s["average_risk_score"],
            r["duration_min"],
        )

    sorted_routes = sorted(enriched, key=rank_key)
    recommended_id = sorted_routes[0]["id"]

    return JsonResponse(
        {
            "origin": origin,
            "destination": destination,
            "depart_at": depart_at.isoformat(),
            "load_weight_lb": load_weight,
            "sample_step_mi": sample_step,
            "routes": enriched,
            "recommended_route_id": recommended_id,
        }
    )


@require_POST
@csrf_exempt
def corridor_weather(request):
    """Lightweight endpoint used by the heatmap: returns 0-48h forecast samples
    along a polyline at the requested hour offset.  Used for the slider UI."""
    try:
        payload = json.loads(request.body.decode("utf-8") or "{}")
    except json.JSONDecodeError:
        return JsonResponse({"error": "invalid JSON body"}, status=400)

    coords = payload.get("coordinates") or []
    hour_offset = int(payload.get("hour_offset", 0))
    if not coords:
        return JsonResponse({"error": "coordinates must be a non-empty list"}, status=400)
    if not 0 <= hour_offset <= 48:
        return JsonResponse({"error": "hour_offset must be in 0..48"}, status=400)

    sample_step = float(payload.get("sample_step_mi") or 25)
    checkpoints = _interpolate_geojson(coords, sample_step)[:50]  # cap to keep API snappy
    target_hour = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0) + timedelta(hours=hour_offset)

    samples = []
    for lat, lon in checkpoints:
        sample = _fetch_weather_hour(lat, lon, target_hour)
        if sample is not None:
            lvl = classify_checkpoint(
                wind_mph=sample["wind_mph"],
                rain_in_hr=sample["precipitation_in_hr"],
                snow_in_hr=sample["snowfall_in_hr"],
                load_lb=0,  # heatmap is route-wide, no load adjustment
            )["overall"]
            samples.append(
                {
                    "lat": lat,
                    "lon": lon,
                    "wind_mph": sample["wind_mph"],
                    "precip_in_hr": sample["precipitation_in_hr"],
                    "snow_in_hr": sample["snowfall_in_hr"],
                    "temp_f": sample["temperature_f"],
                    "risk": lvl,
                    "color": RISK_COLOR[lvl],
                }
            )
    return JsonResponse({"hour_offset": hour_offset, "samples": samples})


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------


def _geocode_one(query: str | None) -> dict[str, float] | None:
    """Geocode a single query and return {lat, lon, display_name} or None."""
    if not query:
        return None
    _nominatim_throttle()
    try:
        resp = requests.get(
            NOMINATIM_URL,
            params={"q": query, "format": "json", "limit": 1},
            headers={"User-Agent": _USER_AGENT, "Accept-Language": "en"},
            timeout=20,
        )
    except requests.RequestException:
        return None
    if resp.status_code != 200:
        return None
    try:
        data = resp.json()
    except ValueError:
        return None
    if not data:
        return None
    item = data[0]
    return {
        "lat": float(item["lat"]),
        "lon": float(item["lon"]),
        "display_name": item.get("display_name", query),
    }


def _fetch_routes(
    origin: dict[str, float],
    destination: dict[str, float],
    alternatives: int = 3,
) -> list[dict[str, Any]]:
    """Call OSRM for up to ``alternatives`` driving routes between origin and
    destination.  Returns a list with geometry, distance (meters) and duration
    (seconds), normalized to imperial units."""

    coords = f"{origin['lon']},{origin['lat']};{destination['lon']},{destination['lat']}"
    try:
        resp = requests.get(
            f"{OSRM_ROUTE_URL}/{coords}",
            params={
                "alternatives": "true" if alternatives > 1 else "false",
                "overview": "full",
                "geometries": "geojson",
                "steps": "false",
            },
            timeout=30,
        )
    except requests.RequestException:
        return []

    if resp.status_code != 200:
        return []
    try:
        data = resp.json()
    except ValueError:
        return []
    if data.get("code") != "Ok":
        return []

    out = []
    for route in data.get("routes", [])[:alternatives]:
        coords_geo = route["geometry"]["coordinates"]
        out.append(
            {
                "distance_mi": route["distance"] / 1609.344,
                "duration_min": route["duration"] / 60.0,
                "geometry": route["geometry"],
            }
        )
    return out


def _evaluate_route(
    checkpoints: list[tuple[float, float]],
    depart_at: datetime,
    load_weight_lb: float,
    sample_step_mi: float,
) -> tuple[list[dict[str, Any]], float, float, float]:
    """Evaluate weather risk at each checkpoint.

    Returns (records, severe_miles, high_miles, risk_sum).  Records contain
    eta, weather, risk classification, and the segment distance attributed to
    that checkpoint's level.
    """
    if len(checkpoints) < 2:
        # Degenerate route: still emit zero records.
        return [], 0.0, 0.0, 0.0

    total_mi = sum(_haversine_mi(a, b) for a, b in zip(checkpoints, checkpoints[1:]))
    # Even spacing: the segment between checkpoint i and i+1 length is shared,
    # so we attribute each segment to the "worse" of its two endpoints.
    records: list[dict[str, Any]] = []
    severe_mi = 0.0
    high_mi = 0.0
    risk_sum = 0.0
    cumulative_mi = 0.0

    # Assume an average truck speed of 55 mph to compute ETAs.  This is a
    # reasonable proxy -- the task explicitly uses the truck's estimated
    # arrival time at each checkpoint, so we derive it from total trip time.
    avg_speed = 55.0
    total_minutes = (total_mi / avg_speed) * 60.0

    for i, (lat, lon) in enumerate(checkpoints):
        fraction = i / max(len(checkpoints) - 1, 1)
        eta = depart_at + timedelta(minutes=total_minutes * fraction)
        weather = _fetch_weather_at(lat, lon, eta)
        if weather is None:
            weather = {"wind_mph": 0, "precipitation_in_hr": 0, "snowfall_in_hr": 0, "temperature_f": 60}
        risk = classify_checkpoint(
            wind_mph=weather["wind_mph"],
            rain_in_hr=weather["precipitation_in_hr"],
            snow_in_hr=weather["snowfall_in_hr"],
            load_lb=load_weight_lb,
        )

        # distance to the next checkpoint (or previous, for the last point)
        seg_dist = 0.0
        if i < len(checkpoints) - 1:
            seg_dist = _haversine_mi((lat, lon), checkpoints[i + 1])
            cumulative_mi += seg_dist
        # Attribute this checkpoint's segment to its own risk
        if risk["overall"] in ("Severe", "No Travel"):
            severe_mi += seg_dist
        if risk["overall"] == "High":
            high_mi += seg_dist
        risk_sum += RISK_RANK[risk["overall"]]

        records.append(
            {
                "index": i,
                "lat": round(lat, 5),
                "lon": round(lon, 5),
                "cumulative_mi": round(cumulative_mi, 1),
                "distance_mi": round(seg_dist, 1) if i < len(checkpoints) - 1 else round(
                    _haversine_mi(checkpoints[-2], checkpoints[-1]) if len(checkpoints) >= 2 else 0.0, 1
                ),
                "eta_iso": eta.isoformat(),
                "weather": {
                    "wind_mph": round(weather["wind_mph"], 1),
                    "precip_in_hr": round(weather["precipitation_in_hr"], 2),
                    "snow_in_hr": round(weather["snowfall_in_hr"], 2),
                    "temp_f": round(weather["temperature_f"], 1),
                    "conditions": weather.get("conditions", ""),
                },
                "risk": {k: v for k, v in risk.items()},
            }
        )

    return records, severe_mi, high_mi, risk_sum


def _fetch_weather_at(lat: float, lon: float, when: datetime) -> dict[str, Any] | None:
    """Fetch a single hourly weather datapoint close to ``when``."""
    when_utc = when.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)
    return _fetch_weather_hour(lat, lon, when_utc)


def _fetch_weather_hour(lat: float, lon: float, when_utc: datetime) -> dict[str, Any] | None:
    """Hit Open-Meteo for the relevant hour's weather."""
    # Open-Meteo gives hourly forecasts; ask for a 48h window around the time
    # we care about so we can pick the matching hour.
    start = (when_utc - timedelta(hours=2)).strftime("%Y-%m-%dT%H:00")
    end = (when_utc + timedelta(hours=6)).strftime("%Y-%m-%dT%H:00")
    try:
        resp = requests.get(
            OPEN_METEO_URL,
            params={
                "latitude": f"{lat:.4f}",
                "longitude": f"{lon:.4f}",
                "hourly": "temperature_2m,precipitation,snowfall,wind_speed_10m,weather_code",
                "start_hour": start,
                "end_hour": end,
                "wind_speed_unit": "mph",
                "temperature_unit": "fahrenheit",
                "precipitation_unit": "inch",
                "timezone": "UTC",
            },
            timeout=15,
        )
    except requests.RequestException:
        return None
    if resp.status_code != 200:
        return None
    try:
        data = resp.json()
    except ValueError:
        return None

    hourly = data.get("hourly") or {}
    times = hourly.get("time") or []
    temps = hourly.get("temperature_2m") or []
    prec = hourly.get("precipitation") or []
    snow = hourly.get("snowfall") or []
    wind = hourly.get("wind_speed_10m") or []
    codes = hourly.get("weather_code") or []

    target = when_utc.strftime("%Y-%m-%dT%H:00")
    best = None
    for i, t in enumerate(times):
        if t == target:
            best = i
            break
    if best is None and times:
        # Closest hour if we missed (timezone rounding, etc.)
        best = min(range(len(times)), key=lambda i: abs(_parse_iso(times[i]) - when_utc).total_seconds())
    if best is None:
        return None

    return {
        "temperature_f": float(temps[best]) if best < len(temps) else 60.0,
        "precipitation_in_hr": float(prec[best]) if best < len(prec) else 0.0,
        "snowfall_in_hr": float(snow[best]) if best < len(snow) else 0.0,
        "wind_mph": float(wind[best]) if best < len(wind) else 0.0,
        "conditions": _weather_code_label(codes[best]) if best < len(codes) else "",
    }


def _parse_iso(s: str) -> datetime:
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00"))
    except ValueError:
        return datetime.now(timezone.utc)


_WEATHER_CODE_LABELS = {
    0: "Clear",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Rime fog",
    51: "Light drizzle",
    53: "Drizzle",
    55: "Heavy drizzle",
    61: "Light rain",
    63: "Rain",
    65: "Heavy rain",
    71: "Light snow",
    73: "Snow",
    75: "Heavy snow",
    77: "Snow grains",
    80: "Rain showers",
    81: "Heavy showers",
    82: "Violent showers",
    85: "Snow showers",
    86: "Heavy snow showers",
    95: "Thunderstorm",
    96: "Thunder + hail",
    99: "Severe thunder",
}


def _weather_code_label(code: int | None) -> str:
    if code is None:
        return ""
    return _WEATHER_CODE_LABELS.get(int(code), f"Code {int(code)}")
