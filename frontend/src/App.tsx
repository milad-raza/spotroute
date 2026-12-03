import { useCallback, useEffect, useState } from "react";
import { RouteForm } from "./components/RouteForm";
import { RouteMap } from "./components/RouteMap";
import { RouteSummary } from "./components/RouteSummary";
import { HeatmapPanel } from "./components/HeatmapPanel";
import { type HeatSample, type PlanRequest, type PlanResponse, planRoute } from "./lib/api";
import { formatDeparture, formatDuration, formatMiles } from "./lib/risk";

export default function App() {
  const [plan, setPlan] = useState<PlanResponse | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<number | null>(null);
  const [heatSamples, setHeatSamples] = useState<HeatSample[]>([]);
  const [heatVisible, setHeatVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runPlan = useCallback(async (req: PlanRequest) => {
    setLoading(true);
    setError(null);
    try {
      const res = await planRoute(req);
      setPlan(res);
      setSelectedRouteId(res.recommended_route_id);
      setHeatSamples([]);
      setHeatVisible(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Auto-run a demo plan so the UI never opens blank.
    runPlan({
      origin: "Denver, CO",
      destination: "Salt Lake City, UT",
      depart_at: new Date(Date.now() + 12 * 3600_000).toISOString(),
      load_weight_lb: 42000,
      sample_step_mi: 25,
    });
  }, [runPlan]);

  const handleHeatSamples = useCallback((hour: number, samples: HeatSample[]) => {
    setHeatSamples(samples);
    setHeatVisible(true);
  }, []);

  const recommended = plan?.routes.find((r) => r.id === plan.recommended_route_id) ?? null;

  return (
    <div className="app">
      <header className="app-header">
        <div>
          <h1>Spotroute</h1>
          <p className="tagline">Weather-aware truck routing — safer trips start with smarter forecasts.</p>
        </div>
        <div className="app-actions">
          <a className="link" href="https://github.com/" target="_blank" rel="noreferrer">GitHub repo</a>
          <a className="link" href="/docs" onClick={(e) => e.preventDefault()}>Docs</a>
          <a className="link" href="https://leafletjs.com/" target="_blank" rel="noreferrer">Map © OSM</a>
        </div>
      </header>

      <main className="layout">
        <aside className="sidebar">
          <RouteForm onSubmit={runPlan} loading={loading} />
          {error && <div className="status error">{error}</div>}
          {recommended && plan && (
            <section className="recommendation">
              <h2>Recommended: {recommended.label}</h2>
              <p>
                {formatMiles(recommended.distance_mi)} · {formatDuration(recommended.duration_min)} ·{" "}
                {formatDeparture(plan.depart_at)}
              </p>
              <p className="reasoning">
                Ranked by <strong>fewest Severe miles</strong>, then{" "}
                <strong>High miles</strong>, then <strong>lowest average risk</strong>, then <strong>shortest time</strong>.
              </p>
            </section>
          )}
          {plan && (
            <RouteSummary
              plan={plan}
              selectedRouteId={selectedRouteId}
              onSelectRoute={setSelectedRouteId}
            />
          )}
          {plan && (
            <HeatmapPanel plan={plan} onSamples={handleHeatSamples} />
          )}
        </aside>

        <section className="map-area">
          {plan ? (
            <RouteMap
              plan={plan}
              recommendedId={plan.recommended_route_id}
              selectedRouteId={selectedRouteId}
              onSelectRoute={setSelectedRouteId}
              heatSamples={heatSamples}
              heatVisible={heatVisible}
            />
          ) : (
            <div className="map-placeholder">Loading first route…</div>
          )}
          <div className="map-overlay">
            <label>
              <input
                type="checkbox"
                checked={heatVisible}
                onChange={(e) => setHeatVisible(e.target.checked)}
                disabled={!heatSamples.length}
              />{" "}
              Show weather heatmap
            </label>
          </div>
        </section>
      </main>

      <footer className="app-footer">
        <span>Routing: OSRM · Weather: Open-Meteo · Geocoding: Nominatim</span>
        <span>Risk model: assessment spec — wind/precip thresholds + load rules.</span>
      </footer>
    </div>
  );
}
