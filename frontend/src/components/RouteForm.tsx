import { useEffect, useState } from "react";
import type { PlanRequest } from "../lib/api";

interface Props {
  onSubmit: (req: PlanRequest) => void;
  loading: boolean;
}

function defaultDeparture(): string {
  // Tomorrow 8am in local time, ISO with timezone offset (not Z, since <input type=datetime-local> prefers offsets).
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(8, 0, 0, 0);
  const tz = -d.getTimezoneOffset();
  const sign = tz >= 0 ? "+" : "-";
  const pad = (n: number) => String(Math.abs(n)).padStart(2, "0");
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}` +
    `${sign}${pad(Math.floor(Math.abs(tz) / 60))}:${pad(Math.abs(tz) % 60)}`
  );
}

export function RouteForm({ onSubmit, loading }: Props) {
  const [origin, setOrigin] = useState("Denver, CO");
  const [destination, setDestination] = useState("Salt Lake City, UT");
  const [departure, setDeparture] = useState(defaultDeparture());
  const [loadWeight, setLoadWeight] = useState(42000);
  const [sampleStep, setSampleStep] = useState<10 | 25 | 50>(25);

  useEffect(() => {
    // Reset to a sensible default in case the browser refuses the computed offset.
    if (!departure) setDeparture(defaultDeparture());
  }, [departure]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    // Convert local datetime-local string (e.g. "2024-05-12T08:00:00-06:00") into a proper ISO with offset.
    const isoDate = new Date(departure);
    onSubmit({
      origin,
      destination,
      depart_at: isoDate.toISOString(),
      load_weight_lb: loadWeight,
      sample_step_mi: sampleStep,
    });
  };

  return (
    <form className="route-form" onSubmit={submit}>
      <h2>Plan a trip</h2>
      <div className="grid">
        <label className="field">
          <span>Origin</span>
          <input
            type="text"
            value={origin}
            placeholder="City, ZIP, or full address"
            onChange={(e) => setOrigin(e.target.value)}
            required
          />
        </label>
        <label className="field">
          <span>Destination</span>
          <input
            type="text"
            value={destination}
            placeholder="City, ZIP, or full address"
            onChange={(e) => setDestination(e.target.value)}
            required
          />
        </label>
        <label className="field">
          <span>Departure</span>
          <input
            type="datetime-local"
            value={departure}
            onChange={(e) => setDeparture(e.target.value)}
            required
          />
        </label>
        <label className="field">
          <span>Load weight (lb)</span>
          <input
            type="number"
            min={0}
            max={120000}
            step={500}
            value={loadWeight}
            onChange={(e) => setLoadWeight(Number(e.target.value))}
            required
          />
        </label>
        <label className="field">
          <span>Sample step</span>
          <select
            value={sampleStep}
            onChange={(e) => setSampleStep(Number(e.target.value) as 10 | 25 | 50)}
          >
            <option value={10}>Every 10 mi (precise)</option>
            <option value={25}>Every 25 mi (default)</option>
            <option value={50}>Every 50 mi (fast)</option>
          </select>
        </label>
        <button type="submit" className="primary" disabled={loading}>
          {loading ? "Routing…" : "Find safest route"}
        </button>
      </div>
    </form>
  );
}
