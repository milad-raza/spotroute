import type { PlanResponse, TruckRoute } from "../lib/api";
import { RISK_COLORS, formatDeparture, formatDuration, formatMiles } from "../lib/risk";

interface Props {
  plan: PlanResponse;
  selectedRouteId: number | null;
  onSelectRoute: (id: number) => void;
}

export function RouteSummary({ plan, selectedRouteId, onSelectRoute }: Props) {
  const activeId = selectedRouteId ?? plan.recommended_route_id;
  const recommendedRoute = plan.routes.find((r) => r.id === plan.recommended_route_id);

  return (
    <div className="routes-container">
      {/* Recommended route highlight banner */}
      {recommendedRoute && (
        <div className="recommendation-hero-card">
          <div className="hero-badge-row">
            <span className="hero-pill">
              <span className="star-icon">★</span> SAFEST ROUTE CHOICE
            </span>
            <span className="route-tag-name">{recommendedRoute.label}</span>
          </div>

          <div className="hero-stats-grid">
            <div className="stat-box">
              <span className="stat-label">Total Distance</span>
              <span className="stat-val">{formatMiles(recommendedRoute.distance_mi)}</span>
            </div>
            <div className="stat-box">
              <span className="stat-label">Estimated Time</span>
              <span className="stat-val">{formatDuration(recommendedRoute.duration_min)}</span>
            </div>
            <div className="stat-box">
              <span className="stat-label">Severe Risk</span>
              <span className={`stat-val ${recommendedRoute.summary.severe_miles > 0 ? "text-danger" : "text-success"}`}>
                {recommendedRoute.summary.severe_miles === 0 ? "0 mi (Clear)" : formatMiles(recommendedRoute.summary.severe_miles)}
              </span>
            </div>
            <div className="stat-box">
              <span className="stat-label">Avg Risk Score</span>
              <span className="stat-val score-pill">
                {recommendedRoute.summary.average_risk_score.toFixed(2)}
              </span>
            </div>
          </div>

          <div className="hero-rationale">
            <span className="rationale-icon">🛡️</span>
            <span>
              Ranked <strong>#1 Safest</strong>: Evaluated <strong>{recommendedRoute.checkpoints.length} weather checkpoints</strong> with zero No-Travel conditions and lowest weather exposure.
            </span>
          </div>
        </div>
      )}

      {/* Alternative routes list */}
      <div className="route-comparison-section">
        <div className="section-header-compact">
          <span className="section-title">All Evaluated Routes ({plan.routes.length})</span>
          <span className="section-meta">{formatDeparture(plan.depart_at)}</span>
        </div>

        <div className="routes-cards-stack">
          {plan.routes.map((route: TruckRoute) => {
            const isSelected = route.id === activeId;
            const isRecommended = route.id === plan.recommended_route_id;

            return (
              <div
                key={route.id}
                className={`route-card ${isSelected ? "selected" : ""} ${isRecommended ? "is-recommended" : ""}`}
                onClick={() => onSelectRoute(route.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    onSelectRoute(route.id);
                  }
                }}
              >
                <div className="card-top-row">
                  <div className="route-identifier">
                    <span className="route-color-dot" data-route-id={route.id}></span>
                    <strong className="route-name">{route.label}</strong>
                    {isRecommended && <span className="mini-badge rec">Recommended</span>}
                    {route.summary.any_no_travel && <span className="mini-badge danger">No Travel Alert</span>}
                  </div>
                  <div className="route-distance-time">
                    <span className="distance-bold">{formatMiles(route.distance_mi)}</span>
                    <span className="time-sub">· {formatDuration(route.duration_min)}</span>
                  </div>
                </div>

                {/* Risk Breakdown Pills */}
                <div className="card-risk-row">
                  <div className="risk-metric-chips">
                    <span
                      className="risk-chip severe"
                      style={{
                        backgroundColor: route.summary.severe_miles > 0 ? "rgba(231, 76, 60, 0.15)" : "#f8fafc",
                        color: route.summary.severe_miles > 0 ? RISK_COLORS.Severe : "#64748b",
                        borderColor: route.summary.severe_miles > 0 ? "rgba(231, 76, 60, 0.3)" : "#e2e8f0",
                      }}
                    >
                      Severe: <strong>{formatMiles(route.summary.severe_miles)}</strong>
                    </span>

                    <span
                      className="risk-chip high"
                      style={{
                        backgroundColor: route.summary.high_miles > 0 ? "rgba(230, 126, 34, 0.15)" : "#f8fafc",
                        color: route.summary.high_miles > 0 ? RISK_COLORS.High : "#64748b",
                        borderColor: route.summary.high_miles > 0 ? "rgba(230, 126, 34, 0.3)" : "#e2e8f0",
                      }}
                    >
                      High: <strong>{formatMiles(route.summary.high_miles)}</strong>
                    </span>

                    <span className="risk-chip neutral">
                      Risk Index: <strong>{route.summary.average_risk_score.toFixed(2)}</strong>
                    </span>
                  </div>

                  <span className={`select-cta ${isSelected ? "active" : ""}`}>
                    {isSelected ? "Active On Map ✓" : "View Route →"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
