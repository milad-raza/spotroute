import { useState, useId } from "react";
import type { PlanRequest } from "../lib/api";

interface Props {
  onSubmit: (req: PlanRequest) => void;
  loading: boolean;
}

// Helpers for formatted dates
function formatDateForInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatTimeForInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const PRESET_ROUTES = [
  { label: "Denver → Salt Lake City", origin: "Denver, CO", destination: "Salt Lake City, UT" },
  { label: "Chicago → New York", origin: "Chicago, IL", destination: "New York, NY" },
  { label: "Seattle → Portland", origin: "Seattle, WA", destination: "Portland, OR" },
  { label: "Dallas → Atlanta", origin: "Dallas, TX", destination: "Atlanta, GA" },
];

export function RouteForm({ onSubmit, loading }: Props) {
  const [origin, setOrigin] = useState("Denver, CO");
  const [destination, setDestination] = useState("Salt Lake City, UT");

  // Date and Time split into clean, reliable controls
  const now = new Date();
  const tomorrowMorning = new Date(now);
  tomorrowMorning.setDate(tomorrowMorning.getDate() + 1);
  tomorrowMorning.setHours(8, 0, 0, 0);

  const [dateStr, setDateStr] = useState(formatDateForInput(tomorrowMorning));
  const [timeStr, setTimeStr] = useState(formatTimeForInput(tomorrowMorning));
  const [activeDatePreset, setActiveDatePreset] = useState<string>("tomorrow");

  const [loadWeight, setLoadWeight] = useState(42000);
  const [sampleStep, setSampleStep] = useState<10 | 25 | 50>(25);

  const originId = useId();
  const destId = useId();
  const dateId = useId();
  const timeId = useId();
  const weightId = useId();

  // Swap origin and destination
  const handleSwap = () => {
    setOrigin(destination);
    setDestination(origin);
  };

  // Quick date presets
  const applyPreset = (presetKey: string) => {
    setActiveDatePreset(presetKey);
    const target = new Date();
    if (presetKey === "now") {
      // current hour rounded up to nearest 15 min
      const m = Math.ceil(target.getMinutes() / 15) * 15;
      target.setMinutes(m, 0, 0);
    } else if (presetKey === "2h") {
      target.setHours(target.getHours() + 2, 0, 0, 0);
    } else if (presetKey === "tomorrow") {
      target.setDate(target.getDate() + 1);
      target.setHours(8, 0, 0, 0);
    } else if (presetKey === "24h") {
      target.setHours(target.getHours() + 24);
    }
    setDateStr(formatDateForInput(target));
    setTimeStr(formatTimeForInput(target));
  };

  // Quick weight presets
  const applyWeight = (w: number) => {
    setLoadWeight(w);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const isoDateTime = new Date(`${dateStr}T${timeStr}:00`).toISOString();
    onSubmit({
      origin,
      destination,
      depart_at: isoDateTime,
      load_weight_lb: loadWeight,
      sample_step_mi: sampleStep,
    });
  };

  // Live load category calculation based on assessment rules
  const getLoadBadge = (lb: number) => {
    if (lb > 40000) {
      return {
        text: "Heavy Load (>40k lb)",
        desc: "Severe risk on 35-44 mph wind · No Travel ≥45 mph",
        colorClass: "badge-heavy",
      };
    }
    if (lb > 30000) {
      return {
        text: "Standard Load (30k-40k lb)",
        desc: "No Travel on 45-54 mph wind",
        colorClass: "badge-standard",
      };
    }
    return {
      text: "Light Load (<30k lb)",
      desc: "Standard risk thresholds apply",
      colorClass: "badge-light",
    };
  };

  const loadBadge = getLoadBadge(loadWeight);

  return (
    <form className="modern-route-form" onSubmit={submit}>
      <div className="form-header">
        <div className="form-title-group">
          <div className="form-icon">🛣️</div>
          <div>
            <h3>Trip Dispatch</h3>
            <p className="subtitle">Configure route, departure & cargo</p>
          </div>
        </div>

        {/* Quick route selector */}
        <div className="quick-routes">
          <select
            className="quick-route-select"
            onChange={(e) => {
              const r = PRESET_ROUTES.find((item) => item.label === e.target.value);
              if (r) {
                setOrigin(r.origin);
                setDestination(r.destination);
              }
            }}
            defaultValue=""
          >
            <option value="" disabled>
              ⚡ Quick Routes
            </option>
            {PRESET_ROUTES.map((r) => (
              <option key={r.label} value={r.label}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Locations with connected line and swap button */}
      <div className="route-endpoints-card">
        <div className="endpoint-row">
          <div className="endpoint-indicator origin-dot">
            <span className="dot-inner"></span>
          </div>
          <div className="endpoint-input-wrap">
            <label htmlFor={originId} className="input-label">
              Origin Address / City
            </label>
            <input
              id={originId}
              type="text"
              className="modern-input"
              value={origin}
              placeholder="e.g. Denver, CO"
              onChange={(e) => setOrigin(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="endpoint-connector">
          <div className="connector-line"></div>
          <button
            type="button"
            className="swap-button"
            onClick={handleSwap}
            title="Swap Origin and Destination"
            aria-label="Swap Origin and Destination"
          >
            ⇅
          </button>
        </div>

        <div className="endpoint-row">
          <div className="endpoint-indicator dest-dot">
            <span className="dot-inner"></span>
          </div>
          <div className="endpoint-input-wrap">
            <label htmlFor={destId} className="input-label">
              Destination Address / City
            </label>
            <input
              id={destId}
              type="text"
              className="modern-input"
              value={destination}
              placeholder="e.g. Salt Lake City, UT"
              onChange={(e) => setDestination(e.target.value)}
              required
            />
          </div>
        </div>
      </div>

      {/* Departure Date & Time with modern presets */}
      <div className="form-section">
        <div className="section-title-row">
          <label className="section-label">
            <span className="icon">🕒</span> Departure Schedule
          </label>
        </div>

        {/* Preset departure pills */}
        <div className="preset-pills">
          <button
            type="button"
            className={`preset-pill ${activeDatePreset === "now" ? "active" : ""}`}
            onClick={() => applyPreset("now")}
          >
            Depart Now
          </button>
          <button
            type="button"
            className={`preset-pill ${activeDatePreset === "2h" ? "active" : ""}`}
            onClick={() => applyPreset("2h")}
          >
            +2 Hours
          </button>
          <button
            type="button"
            className={`preset-pill ${activeDatePreset === "tomorrow" ? "active" : ""}`}
            onClick={() => applyPreset("tomorrow")}
          >
            Tomorrow 8 AM
          </button>
          <button
            type="button"
            className={`preset-pill ${activeDatePreset === "24h" ? "active" : ""}`}
            onClick={() => applyPreset("24h")}
          >
            +24 Hours
          </button>
        </div>

        {/* Clean dual date and time pickers */}
        <div className="datetime-row">
          <div className="input-group">
            <label htmlFor={dateId} className="sub-label">Date</label>
            <div className="input-with-icon">
              <span className="input-addon">📅</span>
              <input
                id={dateId}
                type="date"
                className="modern-input datetime-control"
                value={dateStr}
                onChange={(e) => {
                  setDateStr(e.target.value);
                  setActiveDatePreset("custom");
                }}
                required
              />
            </div>
          </div>

          <div className="input-group">
            <label htmlFor={timeId} className="sub-label">Time</label>
            <div className="input-with-icon">
              <span className="input-addon">⏰</span>
              <input
                id={timeId}
                type="time"
                className="modern-input datetime-control"
                value={timeStr}
                onChange={(e) => {
                  setTimeStr(e.target.value);
                  setActiveDatePreset("custom");
                }}
                required
              />
            </div>
          </div>
        </div>
      </div>

      {/* Cargo Load Weight & Assessment Rules */}
      <div className="form-section">
        <div className="section-title-row">
          <label htmlFor={weightId} className="section-label">
            <span className="icon">⚖️</span> Cargo Weight (lb)
          </label>
          <span className={`load-rule-tag ${loadBadge.colorClass}`}>{loadBadge.text}</span>
        </div>

        <div className="weight-input-container">
          <div className="input-with-icon">
            <span className="input-addon">🚚</span>
            <input
              id={weightId}
              type="number"
              min={0}
              max={100000}
              step={500}
              className="modern-input weight-input"
              value={loadWeight}
              onChange={(e) => setLoadWeight(Number(e.target.value))}
              required
            />
            <span className="weight-unit">lb</span>
          </div>

          {/* Quick weight selector chips */}
          <div className="weight-chips">
            {[25000, 35000, 42000, 60000].map((w) => (
              <button
                key={w}
                type="button"
                className={`weight-chip ${loadWeight === w ? "active" : ""}`}
                onClick={() => applyWeight(w)}
              >
                {(w / 1000).toFixed(0)}k lb
              </button>
            ))}
          </div>
        </div>
        <p className="load-rule-desc">{loadBadge.desc}</p>
      </div>

      {/* Weather sampling step segmented control */}
      <div className="form-section">
        <label className="section-label">
          <span className="icon">📍</span> Weather Sampling Resolution
        </label>
        <div className="segmented-control">
          {[
            { val: 10, label: "10 mi", hint: "High precision" },
            { val: 25, label: "25 mi", hint: "Recommended" },
            { val: 50, label: "50 mi", hint: "Fast preview" },
          ].map((item) => (
            <button
              key={item.val}
              type="button"
              className={`segment-btn ${sampleStep === item.val ? "active" : ""}`}
              onClick={() => setSampleStep(item.val as 10 | 25 | 50)}
            >
              <span className="segment-main">{item.label}</span>
              <span className="segment-hint">{item.hint}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Primary Action Button */}
      <button type="submit" className="modern-submit-btn" disabled={loading}>
        {loading ? (
          <span className="btn-loading-state">
            <span className="spinner"></span>
            <span>Calculating Weather Risk & ETAs...</span>
          </span>
        ) : (
          <span className="btn-content">
            <span className="btn-icon">⚡</span>
            <span>Calculate Safest Route</span>
          </span>
        )}
      </button>
    </form>
  );
}
