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

  return (
    <section className="heatmap-card">
      <header>
        <h2>Weather heatmap</h2>
        <small>Sampling forecast along {primaryRoute?.label ?? "the recommended route"}.</small>
      </header>

      <div className="hour-slider">
        <input
          type="range"
          min={0}
          max={48}
          value={hour}
          step={1}
          onChange={(e) => setHour(Number(e.target.value))}
          aria-label="Forecast hour offset"
        />
        <strong className="hour-label">+{hour}h</strong>
      </div>

      <div className="legend">
        {legend.map((l) => (
          <span key={l.key} className="legend-item">
            <span className="dot" style={{ background: RISK_COLORS[l.key] }} />
            {l.label}: {counts[l.key] ?? 0}
          </span>
        ))}
      </div>

      {loading && <div className="status loading">Loading {48 - hour}h forecast samples…</div>}
      {error && <div className="status error">Heatmap error: {error}</div>}
      {!loading && !error && samples.length === 0 && (
        <div className="status empty">Move the slider to load weather for this hour.</div>
      )}
    </section>
  );
}
