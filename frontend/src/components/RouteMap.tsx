import { useEffect, useMemo, useRef } from "react";
import { MapContainer, TileLayer, Polyline, CircleMarker, Popup, useMap } from "react-leaflet";
import L from "leaflet";

import type { HeatSample, PlanResponse, TruckRoute } from "../lib/api";
import { RISK_COLORS } from "../lib/risk";
import { HeatLayer } from "./HeatLayer";

import "leaflet/dist/leaflet.css";

// react-leaflet relies on default icon URLs that webpack/vite don't bundle by
// default. We point the prototype to the CDN copy to keep things working.
delete (L.Icon.Default.prototype as unknown as { _getIconUrl?: unknown })._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

const ROUTE_COLORS = ["#1d4ed8", "#9333ea", "#0891b2"];

interface Props {
  plan: PlanResponse;
  recommendedId: number;
  selectedRouteId: number | null;
  onSelectRoute: (id: number) => void;
  heatSamples: HeatSample[];
  heatVisible: boolean;
}

function FitBounds({ plan }: { plan: PlanResponse }) {
  const map = useMap();
  const fittedRef = useRef<string | null>(null);
  const sig = `${plan.origin.lat},${plan.origin.lon}-${plan.destination.lat},${plan.destination.lon}`;
  useEffect(() => {
    if (fittedRef.current === sig) return;
    const bounds = L.latLngBounds([
      [plan.origin.lat, plan.origin.lon],
      [plan.destination.lat, plan.destination.lon],
    ]);
    map.fitBounds(bounds.pad(0.15));
    fittedRef.current = sig;
  }, [map, sig, plan]);
  return null;
}

export function RouteMap({
  plan,
  recommendedId,
  selectedRouteId,
  onSelectRoute,
  heatSamples,
  heatVisible,
}: Props) {
  const heatPoints = useMemo<Array<[number, number, number]>>(() => {
    return heatSamples.map((s) => {
      const intensity =
        s.risk === "No Travel" ? 1 :
        s.risk === "Severe" ? 0.9 :
        s.risk === "High" ? 0.75 :
        s.risk === "Moderate" ? 0.5 :
        0.15;
      return [s.lat, s.lon, intensity];
    });
  }, [heatSamples]);

  return (
    <MapContainer
      className="map"
      center={[plan.origin.lat, plan.origin.lon]}
      zoom={6}
      scrollWheelZoom
      preferCanvas
      worldCopyJump
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FitBounds plan={plan} />
      {heatVisible && heatPoints.length > 0 && <HeatLayer points={heatPoints} />}

      {plan.routes.map((route, idx) => {
        const latlngs: [number, number][] = route.geometry.coordinates.map(
          ([lon, lat]) => [lat, lon] as [number, number],
        );
        const isRecommended = route.id === recommendedId;
        const isSelected = selectedRouteId === route.id;
        const color = isRecommended ? "#15803d" : ROUTE_COLORS[idx % ROUTE_COLORS.length];
        return (
          <Polyline
            key={route.id}
            positions={latlngs}
            pathOptions={{
              color,
              weight: isSelected || isRecommended ? 7 : 4,
              opacity: isSelected ? 1 : isRecommended ? 0.95 : 0.7,
              dashArray: isSelected || isRecommended ? undefined : "6 8",
            }}
            eventHandlers={{
              click: () => onSelectRoute(route.id),
            }}
          />
        );
      })}

      {/* Endpoint markers */}
      <CircleMarker
        center={[plan.origin.lat, plan.origin.lon]}
        radius={9}
        pathOptions={{ color: "#111", fillColor: "#22c55e", fillOpacity: 1, weight: 2 }}
      >
        <Popup>
          <strong>Origin</strong>
          <div>{plan.origin.display_name}</div>
        </Popup>
      </CircleMarker>
      <CircleMarker
        center={[plan.destination.lat, plan.destination.lon]}
        radius={9}
        pathOptions={{ color: "#111", fillColor: "#ef4444", fillOpacity: 1, weight: 2 }}
      >
        <Popup>
          <strong>Destination</strong>
          <div>{plan.destination.display_name}</div>
        </Popup>
      </CircleMarker>

      {/* Checkpoints for the currently selected (or recommended) route */}
      {plan.routes
        .filter((r) => r.id === (selectedRouteId ?? recommendedId))
        .map((r: TruckRoute) =>
          r.checkpoints.map((cp) => (
            <CircleMarker
              key={`${r.id}-${cp.index}`}
              center={[cp.lat, cp.lon]}
              radius={cp.risk.overall === "Severe" || cp.risk.overall === "No Travel" ? 7 : 5}
              pathOptions={{
                color: "#111",
                weight: 1,
                fillColor: RISK_COLORS[cp.risk.overall],
                fillOpacity: 0.92,
              }}
            >
              <Popup>
                <div style={{ minWidth: 180 }}>
                  <strong>Checkpoint #{cp.index + 1}</strong>
                  <div style={{ fontSize: 12, color: "#555" }}>
                    {cp.cumulative_mi} mi · ETA {new Date(cp.eta_iso).toLocaleString()}
                  </div>
                  <hr style={{ margin: "6px 0" }} />
                  <div>
                    Wind: {cp.weather.wind_mph} mph ({cp.risk.wind})
                  </div>
                  <div>
                    Rain: {cp.weather.precip_in_hr} in/hr ({cp.risk.rain})
                  </div>
                  <div>
                    Snow: {cp.weather.snow_in_hr} in/hr ({cp.risk.snow})
                  </div>
                  <div>Temp: {cp.weather.temp_f} °F</div>
                  <div>
                    <strong>Overall:</strong>{" "}
                    <span style={{ color: RISK_COLORS[cp.risk.overall] }}>{cp.risk.overall}</span>
                  </div>
                </div>
              </Popup>
            </CircleMarker>
          )),
        )}
    </MapContainer>
  );
}
