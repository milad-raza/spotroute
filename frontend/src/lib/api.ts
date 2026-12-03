// API client for the Spotroute Django backend.
// In dev, Vite proxies /api/* -> http://localhost:8000/api/* (see vite.config.ts).
// In prod, the SPA is served alongside Django using a single origin.

export type RiskLevel = "Low" | "Moderate" | "High" | "Severe" | "No Travel";

export interface RiskBreakdown {
  wind: RiskLevel;
  rain: RiskLevel;
  snow: RiskLevel;
  overall: RiskLevel;
}

export interface CheckpointWeather {
  wind_mph: number;
  precip_in_hr: number;
  snow_in_hr: number;
  temp_f: number;
  conditions: string;
}

export interface CheckpointRecord {
  index: number;
  lat: number;
  lon: number;
  cumulative_mi: number;
  distance_mi: number;
  eta_iso: string;
  weather: CheckpointWeather;
  risk: RiskBreakdown;
}

export interface RouteSummary {
  severe_miles: number;
  high_miles: number;
  no_travel_miles: number;
  average_risk_score: number;
  any_no_travel: boolean;
}

export interface TruckRoute {
  id: number;
  label: string;
  distance_mi: number;
  duration_min: number;
  geometry: { type: "LineString"; coordinates: [number, number][] };
  checkpoints: CheckpointRecord[];
  summary: RouteSummary;
}

export interface PlanResponse {
  origin: { lat: number; lon: number; display_name: string };
  destination: { lat: number; lon: number; display_name: string };
  depart_at: string;
  load_weight_lb: number;
  sample_step_mi: number;
  routes: TruckRoute[];
  recommended_route_id: number;
}

export interface HeatSample {
  lat: number;
  lon: number;
  wind_mph: number;
  precip_in_hr: number;
  snow_in_hr: number;
  temp_f: number;
  risk: RiskLevel;
  color: string;
}

export interface PlanRequest {
  origin: string;
  destination: string;
  depart_at: string;
  load_weight_lb: number;
  sample_step_mi: 10 | 25 | 50;
}

async function jsonFetch<T>(input: RequestInfo, init?: RequestInit): Promise<T> {
  const res = await fetch(input, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  if (!res.ok) {
    let detail = "";
    try {
      const body = await res.json();
      detail = body.error || JSON.stringify(body);
    } catch {
      detail = await res.text().catch(() => "");
    }
    throw new Error(detail || `${res.status} ${res.statusText}`);
  }
  return (await res.json()) as T;
}

export function planRoute(req: PlanRequest): Promise<PlanResponse> {
  return jsonFetch<PlanResponse>("/api/route/", {
    method: "POST",
    body: JSON.stringify(req),
  });
}

export function fetchCorridorWeather(
  coordinates: [number, number][],
  hourOffset: number,
  sampleStepMi: number,
): Promise<{ hour_offset: number; samples: HeatSample[] }> {
  return jsonFetch<{ hour_offset: number; samples: HeatSample[] }>("/api/corridor-weather/", {
    method: "POST",
    body: JSON.stringify({ coordinates, hour_offset: hourOffset, sample_step_mi: sampleStepMi }),
  });
}
