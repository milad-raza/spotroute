// Lightweight wrapper around the leaflet.heat plugin so it can be used from React.
import { useEffect } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";

import "leaflet.heat";

interface Props {
  points: Array<[number, number, number]>; // [lat, lon, intensity 0..1]
  options?: { radius?: number; blur?: number; max?: number; minOpacity?: number };
}

export function HeatLayer({ points, options = {} }: Props) {
  const map = useMap();
  useEffect(() => {
    if (!points.length) return;
    const layer = (L as unknown as { heatLayer: (pts: typeof points, opts: object) => L.Layer })
      .heatLayer(points, {
        radius: 28,
        blur: 24,
        max: 1,
        minOpacity: 0.35,
        gradient: {
          0.0: "#2ecc71",
          0.4: "#f1c40f",
          0.7: "#e67e22",
          0.85: "#e74c3c",
          1.0: "#7f1d1d",
        },
        ...options,
      });
    layer.addTo(map);
    return () => {
      map.removeLayer(layer);
    };
  }, [map, points, options]);
  return null;
}
