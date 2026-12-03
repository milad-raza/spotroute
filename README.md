# Spotroute — Weather-Aware Truck Routing

A React + Django full-stack web app that helps a truck driver choose the safest
route between two points based on the **weather**, **load weight**, and
**travel time** along the way.

Built end-to-end for the Full-Stack Developer assessment.

![Spotroute map screenshot — placeholder, see front end in person]

---

## What's inside

| Folder | Purpose |
| --- | --- |
| `backend/`  | Django + DRF backend. Geocoding via OSM Nominatim, routing via OSRM, weather via Open-Meteo, plus risk classification and route recommendation. |
| `frontend/` | Vite + React + TypeScript SPA. Leaflet map with multi-route polylines, checkpoint risk markers, and a heatmap with a 0-48 hour forecast slider. |
| `Dockerfile`, `docker-compose.yml`, `nginx.conf`, `Caddyfile` | Production deployment artefacts (single image, optional nginx / Caddy). |
| `oracle-setup.sh` | One-shot install script for a fresh Oracle Always-Free VM. |
| `render.yaml` | One-click Render.com blueprint (fallback). |
| `uploads/`  | The assessment brief (PDF). |
| `backend/test_risk.py` | Unit tests for every spec risk threshold (21/21 pass). |

### Pipeline (per request)

1. **Geocode** origin & destination using OSM Nominatim (cached 24 h, throttled to ≤1 req/sec per their usage policy).
2. **Fetch up to 3 alternative routes** from OSRM, returning GeoJSON polylines.
3. **Sample checkpoints** along each route every 10 / 25 / 50 miles (configurable).
4. **Estimate arrival time** at every checkpoint assuming a constant 55 mph (the road-speed proxy the spec asks for) and pull the **hourly forecast** for that exact time from Open-Meteo.
5. **Classify** wind/rain/snow at each checkpoint into Low → No Travel using the spec thresholds; then apply the **load rules** (`>=55 mph` always No Travel, `45-54 + >30k lb` No Travel, `35-44 + >40k lb` Severe).
6. **Recommend** the safest route by `(no_travel_penalty, severe_miles, high_miles, avg_risk_score, duration)`.
7. **Render** the 3 routes on a Leaflet map with risk-coloured checkpoints, plus a heatmap for any hour in `0..48 h`.

---

## Running locally

```bash
# 1. Backend (Python 3.11+)
python3 -m venv backend/.venv
source backend/.venv/bin/activate
pip install -r backend/requirements.txt
cd backend && python manage.py migrate

# 2. Frontend
cd ../frontend
npm install

# 3. Run both (two terminals, or use the combined prod recipe below)
# Backend on :8000
cd ../backend && python manage.py runserver 0.0.0.0:8000
# Frontend on :5173 (proxies /api/* to :8000)
cd ../frontend && npm run dev -- --host 0.0.0.0
```

Open <http://localhost:5173>. The app auto-runs a Denver → Salt Lake City demo
plan so you don't open to a blank screen.

### Production build (single origin)

```bash
cd frontend && npm run build      # outputs to ../backend/static
cd ../backend && gunicorn spotroute.wsgi:application --bind 0.0.0.0:8000
# The Django app serves /api/* and the React SPA (with index.html fallback) from /
```

---

## API

All endpoints are JSON over HTTPS (in dev, HTTP from the proxy).

### `POST /api/route/`

```json
{
  "origin": "Denver, CO",
  "destination": "Salt Lake City, UT",
  "depart_at": "2026-12-03T08:00:00-07:00",
  "load_weight_lb": 42000,
  "sample_step_mi": 25
}
```

Returns the full plan: 3 routes, every checkpoint with ETA, weather snapshot
and per-condition risk classes, route summaries, and `recommended_route_id`.

### `POST /api/corridor-weather/`

```json
{ "coordinates": [[lon, lat], ...], "hour_offset": 12, "sample_step_mi": 25 }
```

Drives the heatmap slider. No load rules applied — the heatmap is route-wide.

### `GET /api/health/`

`{"status":"ok"}`

### `GET /api/geocode/?q=Denver,CO`

Nominatim wrapper with caching.

---

## Risk model

Implemented in `backend/routing/views.py::classify_checkpoint` and covered by
`backend/test_risk.py` (21/21 assertions):

```
Wind  <25  | 25-34  | 35-44  | 45-54  | >=55     mph  => Low | Mod | High | Severe | No Travel
Rain  <0.1 | 0.1-0.25| 0.25-0.5| 0.5-1.0| >1.0    in/hr => Low | Mod | High | Severe | No Travel
Snow  <0.5 | 0.5-1.0| 1.0-2.0| 2.0-3.0| >3.0    in/hr => Low | Mod | High | Severe | No Travel
```

Load rules take precedence over the per-condition minimum:
- Wind ≥ 55 mph ⇒ No Travel (always)
- Wind 45-54 mph + load > 30,000 lb ⇒ No Travel
- Wind 35-44 mph + load > 40,000 lb ⇒ Severe

Recommendation ranks routes by:
1. **No-Travel penalty** (avoid first),
2. fewest **Severe miles**,
3. fewest **High miles**,
4. lowest **average risk score**,
5. shortest **travel time**.

---

## Testing

```bash
python backend/test_risk.py        # 21/21 spec thresholds pass
```

Frontend has no test suite (out of scope for the assessment); the type
checker passes (`tsc -b` is part of `npm run build`).

---

# Deployment — Oracle Cloud Always-Free VM

> Recommended host.  Free, always-on, no cold-starts, ~15 minutes from a
> freshly-launched VM to a public HTTPS link.

## One-time setup

1. **Create the VM.** In Oracle Cloud → Compute → Instances → Create instance.
   - Shape: `VM.Standard.A1.Flex`, 1 OCPU / 6 GB RAM (free tier)
   - Image: **Canonical Ubuntu 22.04 (aarch64)** for Ampere ARM
   - Networking: assign the default VCN, attach a **public IPv4**, **enable
     SSH on port 22**
   - **Download the SSH private key** Oracle generates (you'll need it)
2. **Open ports 80 and 443.** Oracle's default security list *only* allows 22.
   Go to Networking → Virtual Cloud Networks → your VCN → Public Subnet →
   Security List → Add Ingress Rules for `0.0.0.0/0` on TCP 80 + TCP 443.
3. **SSH in.**
   ```bash
   ssh -i ~/Downloads/oracle-key.key ubuntu@<public-ip>
   ```
4. **Upload the project.** Either clone it from Git or `scp -r ./spotroute ubuntu@<ip>:~`.
5. **Run the bootstrap script.**
   ```bash
   cd ~/spotroute
   REPO_URL=''  PUBLIC_HOST='trucks.example.com'  bash oracle-setup.sh
   ```
   The script installs Docker, writes a `.env` with a random `SECRET_KEY` and
   the right `ALLOWED_HOSTS`, and starts the stack with `docker compose up`.
6. **Add TLS with Caddy (optional but recommended).** Edit `Caddyfile`, change
   `trucks.example.com` to your real domain, point DNS at the VM's public IP,
   then:
   ```bash
   sudo docker run -d --name caddy --restart=unless-stopped \
     -p 80:80 -p 443:443 \
     -v "$PWD/Caddyfile:/etc/caddy/Caddyfile" \
     -v caddy_data:/data -v caddy_config:/config \
     caddy:2-alpine
   ```
   Caddy reads the file and obtains a Let's Encrypt certificate automatically.
   Caddy renews it without you doing anything.

## Day-to-day operations

```bash
cd ~/spotroute
sudo docker compose ps                    # status
sudo docker compose logs -f web           # tail app logs
sudo docker compose restart web           # restart after pulling new code
sudo docker compose down && sudo docker compose up -d --build   # rebuild
```

To update after pushing new code to the repo:

```bash
cd ~/spotroute
git pull
sudo docker compose up -d --build
```

## Why this stack for Oracle

- **Docker Compose** keeps the architecture identical between your laptop and
  the VM — no surprises.
- **WhiteNoise** inside the container serves the React build + Leaflet CSS
  directly from Django with gzip, so the only thing in front of gunicorn is
  Caddy (TLS) or nginx (caching + rate-limiting).
- **3 gunicorn workers** comfortably handle a few hundred RPM on 1 OCPU.
- **Caddy > nginx for TLS** here because it's literally one line.
- **`docker compose` volumes for the SQLite DB** survive container restarts;
  move to managed Postgres (free tier on Render, Neon, or Supabase) if you
  want a real DB and set `DATABASE_URL=postgres://...` in `.env`.

## What's NOT needed on Oracle

- No reverse proxy beyond optional Caddy.  The Django app is HTTP/2-capable
  out of the box if you put it behind a TLS proxy.
- No CAG.  Always-Free instances already are in a free data centre.

---

# Deploying elsewhere (fallback)

| Host | What to do |
| --- | --- |
| **Render.com** (free blueprint) | Push to GitHub → "New Blueprint Instance" → point at the repo. `render.yaml` is ready. Caveat: free plan sleeps after 15 min idle. |
| **Fly.io** | `fly launch --dockerfile Dockerfile --no-deploy` then `fly deploy`. Free small VM, no sleep. |
| **Railway.app** | `railway up` from the project root. ~$5 free credit per month. |

For all three you just push the repo; nothing extra to install.

---

# What I'd do with another week

- **Caching for weather + routing** to drop trip-plan latency below 1 s for repeat calls.
- **Postgres + PostGIS** for storing historical weather, geofencing, and route corridors.
- **FEMA/NWS hazard overlays** for severe weather alerts that even the public forecast misses.
- **Driver preferences** (tolls, fuel stops, rest areas, hours-of-service).
- **Mobile-friendly map UI** and offline caching for in-cab use.

---

# External services

- **OSM Nominatim** — geocoding (no key, but rate-limited; we throttle + cache).
- **OSRM demo server** — driving routes (3 alternatives when available).
- **Open-Meteo** — hourly weather forecast, 0-48 h. No key required.

For production, swap the OSRM endpoint to a self-hosted instance and consider
a paid weather vendor (Tomorrow.io, Climacell, or Vaisala) for higher accuracy.
