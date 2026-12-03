import type { PlanResponse, TruckRoute } from "../lib/api";
import { RISK_COLORS, formatDeparture, formatDuration, formatMiles } from "../lib/risk";

interface Props {
  plan: PlanResponse;
  selectedRouteId: number | null;
  onSelectRoute: (id: number) => void;
}

export function RouteSummary({ plan, selectedRouteId, onSelectRoute }: Props) {
  const active = selectedRouteId ?? plan.recommended_route_id;

  return (
    <section className="summary-card">
      <header>
        <h2>Routes</h2>
        <small>
          {formatDeparture(plan.depart_at)} · {plan.load_weight_lb.toLocaleString()} lb · every {plan.sample_step_mi} mi
        </small>
      </header>
      <ul className="route-list">
        {plan.routes.map((route: TruckRoute) => {
          const isActive = route.id === active;
          const isRecommended = route.id === plan.recommended_route_id;
          return (
            <li
              key={route.id}
              className={isActive ? "route-item active" : "route-item"}
              onClick={() => onSelectRoute(route.id)}
            >
              <div className="route-item-head">
                <strong>
                  {route.label}{" "}
                  {isRecommended && <span className="badge recommended">Recommended</span>}
                  {route.summary.any_no_travel && <span className="badge danger">No Travel</span>}
                </strong>
                <span className="route-metrics">
                  {formatMiles(route.distance_mi)} · {formatDuration(route.duration_min)}
                </span>
              </div>
              <div className="risk-pills">
                <span className="pill" style={{ background: RISK_COLORS.Severe }}>
                  Severe {formatMiles(route.summary.severe_miles)}
                </span>
                <span className="pill" style={{ background: RISK_COLORS.High }}>
                  High {formatMiles(route.summary.high_miles)}
                </span>
                <span className="pill neutral">Avg risk {route.summary.average_risk_score.toFixed(2)}</span>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
