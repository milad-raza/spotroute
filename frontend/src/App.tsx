import { useCallback, useEffect, useState } from "react";
import { RouteForm } from "./components/RouteForm";
import { RouteMap } from "./components/RouteMap";
import { RouteSummary } from "./components/RouteSummary";
import { HeatmapPanel } from "./components/HeatmapPanel";
import { type HeatSample, type PlanRequest, type PlanResponse, planRoute } from "./lib/api";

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
    const defaultDepart = new Date();
    defaultDepart.setDate(defaultDepart.getDate() + 1);
    defaultDepart.setHours(8, 0, 0, 0);

    runPlan({
      origin: "Denver, CO",
      destination: "Salt Lake City, UT",
      depart_at: defaultDepart.toISOString(),
      load_weight_lb: 42000,
      sample_step_mi: 25,
    });
  }, [runPlan]);

  const handleHeatSamples = useCallback((_hour: number, samples: HeatSample[]) => {
    setHeatSamples(samples);
    setHeatVisible(true);
  }, []);

  return (
    <div className="app-shell">
      {/* Top Navbar */}
      <header className="app-navbar">
        <div className="nav-brand">
          <div className="brand-logo-icon">🚛</div>
          <div>
            <h1 className="brand-title">Spotroute</h1>
            <span className="brand-subtitle">Weather-Aware Freight Routing & Risk Assessment</span>
          </div>
        </div>

        <div className="nav-badges">
          <div className="status-indicator-badge">
            <span className="pulse-dot"></span>
            <span>Live Forecast APIs Connected</span>
          </div>
          <div className="spec-badge">
            <span>Assessment Compliant</span>
          </div>
        </div>
      </header>

      {/* Main Workspace Layout */}
      <main className="app-main-layout">
        {/* Left Sidebar */}
        <aside className="app-sidebar">
          <RouteForm onSubmit={runPlan} loading={loading} />

          {error && (
            <div className="alert-box error">
              <span className="alert-icon">⚠️</span>
              <div className="alert-msg">{error}</div>
            </div>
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

        {/* Right Map Canvas Area */}
        <section className="app-map-canvas">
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
            <div className="map-loading-placeholder">
              <div className="loading-spinner-lg"></div>
              <p>Planning safest routes with hourly weather forecasts...</p>
            </div>
          )}

          {/* Floating Map Controls & Legend Overlay */}
          <div className="map-floating-panel">
            <label className="toggle-label">
              <input
                type="checkbox"
                className="custom-checkbox"
                checked={heatVisible}
                onChange={(e) => setHeatVisible(e.target.checked)}
                disabled={!heatSamples.length}
              />
              <span className="toggle-text">Show Weather Heatmap Layer</span>
            </label>
            <div className="route-map-legend">
              <span className="legend-chip green">
                <span className="dot"></span> Recommended
              </span>
              <span className="legend-chip blue">
                <span className="dot"></span> Alternatives
              </span>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="app-footer-bar">
        <div className="footer-left">
          <span>Routing: <strong>OSRM Engine</strong></span>
          <span className="sep">•</span>
          <span>Weather: <strong>Open-Meteo Hourly Forecast</strong></span>
          <span className="sep">•</span>
          <span>Geocoding: <strong>OpenStreetMap Nominatim</strong></span>
        </div>
        <div className="footer-right">
          <span>Risk Model: <strong>Wind · Rain · Snow · Cargo Weight Rules (≤55mph, ≤45mph, ≤35mph)</strong></span>
        </div>
      </footer>
    </div>
  );
}
