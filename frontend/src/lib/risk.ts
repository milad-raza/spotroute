// Shared color & utility helpers for rendering risk on the map and UI.

import type { RiskLevel } from "./api";

export const RISK_COLORS: Record<RiskLevel, string> = {
  Low: "#2ecc71",
  Moderate: "#f1c40f",
  High: "#e67e22",
  Severe: "#e74c3c",
  "No Travel": "#7f1d1d",
};

export function severity(score: number): "info" | "warn" | "danger" {
  if (score >= 4) return "danger";
  if (score >= 2) return "warn";
  return "info";
}

export function formatMiles(mi: number) {
  return `${mi.toFixed(1)} mi`;
}

export function formatDuration(min: number) {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (h === 0) return `${m} min`;
  return `${h}h ${m}m`;
}

export function formatDeparture(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
