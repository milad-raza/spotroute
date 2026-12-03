import { useEffect, useMemo, useState } from "react";
import type { HeatSample, PlanResponse, TruckRoute } from "../lib/api";
import { fetchCorridorWeather } from "../lib/api";
import { RISK_COLORS } from "../lib/risk";

interface Props {
  plan: PlanResponse;
  onSamples: (hour: number, samples: HeatSample[]) => void;
}

export function HeatmapPanel({ plan, onSamples }: Props) {
  const [hour, setHour] = useState(0);
  const [samples, setSamples] = useState<HeatSample[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Use the best route geometry by default (recommended).
  const primaryRoute = useMemo<TruckRoute | undefined>(
    () => plan.routes.find((r) => r.id === plan.recommended_route_id) ?? plan.routes[0],
    [plan],
  );

  useEffect(() => {
    if (!primaryRoute) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchCorridorWeather(primaryRoute.geometry.coordinates, hour, plan.sample_step_mi)
      .then((data) => {
        if (cancelled) return;
        setSamples(data.samples);
        onSamples(hour, data.samples);
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setError(err.message);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [hour, primaryRoute, plan.sample_step_mi, onSamples]);

  const legend: Array<{ label: string; key: keyof typeof RISK_COLORS }> = [
    { label: "Low", key: "Low" },
    { label: "Moderate", key: "Moderate" },
    { label: "High", key: "High" },
    { label: "Severe", key: "Severe" },
    { label: "No Travel", key: "No Travel" },
  ];

  const counts = useMemo(() => {
    const out: Record<string, number> = { Low: 0, Moderate: 0, High: 0, Severe: 0, "No Travel": 0 };
    samples.forEach((s) => {
      out[s.risk] = (out[s.risk] ?? 0) + 1;
    });
    return out;
  }, [samples]);

  // Quick hour jumps
  const hourPresets = [0, 6, 12, 24, 36, 48];

  return (
    <div className="modern-heatmap-card">
      <div className="heatmap-header">
        <div className="heatmap-title-group">
          <span className="weather-icon">🌦️</span>
          <div>
            <h4>Corridor Weather Radar</h4>
            <span className="heatmap-sub">0–48 Hour Forecast Window</span>
          </div>
        </div>
        <div className="current-hour-badge">
          {hour === 0 ? "Live (Now)" : `+${hour} hrs`}
        </div>
      </div>

      {/* Modern Slider & Quick Jump Buttons */}
      <div className="slider-wrapper">
        <div className="slider-track-container">
          <input
            type="range"
            min={0}
            max={48}
            value={hour}
            step={1}
            className="modern-range-slider"
            onChange={(e) => setHour(Number(e.target.value))}
            aria-label="Forecast hour offset"
          />
        </div>

        {/* Quick jump pills */}
        <div className="hour-quick-jumps">
          {hourPresets.map((h) => (
            <button
              key={h}
              type="button"
              className={`hour-chip ${hour === h ? "active" : ""}`}
              onClick={() => setHour(h)}
            >
              {h === 0 ? "Now" : `+${h}h`}
            </button>
          ))}
        </div>
      </div>

      {/* Legend & Risk Distribution Chips */}
      <div className="risk-legend-bar">
        {legend.map((l) => (
          <div key={l.key} className="legend-chip">
            <span className="color-indicator" style={{ backgroundColor: RISK_COLORS[l.key] }} />
            <span className="legend-label">{l.label}</span>
            <span className="legend-count">{counts[l.key] ?? 0}</span>
          </div>
        ))}
      </div>

      {loading && (
        <div className="panel-status loading">
          <span className="mini-spinner"></span> Loading +{hour}h weather models...
        </div>
      )}
      {error && <div className="panel-status error">⚠️ Forecast error: {error}</div>}
    </div>
  );
}