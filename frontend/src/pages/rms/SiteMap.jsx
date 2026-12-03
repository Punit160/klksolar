import { useEffect } from "react";
import { Link } from "react-router-dom";
import { CircleMarker, MapContainer, Popup, TileLayer, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { consumerName, formatNumber } from "../../data/rmsData";

const COLORS = {
  generating: "#10B981",
  partial: "#F97316",
  offline: "#EF4444",
  idle: "#94A3B8",
  none: "#94A3B8",
  pending: "#F97316",
  error: "#EF4444",
};

export function plantMarker(plant, state, { selected = false } = {}) {
  const latitude = Number(plant.consumer?.latitude);
  const longitude = Number(plant.consumer?.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) < 0.01 && Math.abs(longitude) < 0.01) return null;
  return {
    id: plant.consumer.consumer_id,
    position: [latitude, longitude],
    color: COLORS[state?.key] || "#1d4ed8",
    selected,
    title: consumerName(plant.consumer),
    detail: `${plant.consumer.consumer_id} · ${plant.consumer.district_name} · ${formatNumber(plant.installation?.system_capacity_kw, 2)} kW`,
    status: state?.label || "",
    to: `/plants/${plant.consumer.consumer_id}`,
  };
}

function FitBounds({ markers }) {
  const map = useMap();
  const signature = markers.map((marker) => marker.position.join(",")).join("|");

  useEffect(() => {
    if (!markers.length) return;
    if (markers.length === 1) {
      map.setView(markers[0].position, 14);
      return;
    }
    map.fitBounds(markers.map((marker) => marker.position), { padding: [36, 36], maxZoom: 11 });
  }, [map, markers, signature]);

  return null;
}

function SiteMap({ markers, height = 420 }) {
  const points = markers.filter(Boolean);
  return (
    <div className="rms-map" style={{ height }}>
      <MapContainer center={[15.9, 80.2]} zoom={7} scrollWheelZoom style={{ height: "100%", width: "100%" }}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <FitBounds markers={points} />
        {points.map((marker) => (
          <CircleMarker
            key={marker.id}
            center={marker.position}
            radius={marker.selected ? 12 : 8}
            pathOptions={{ color: "#ffffff", weight: 2, fillColor: marker.color, fillOpacity: 0.95 }}
          >
            <Popup>
              <strong>{marker.title}</strong>
              <div>{marker.detail}</div>
              {marker.status && <div>{marker.status}</div>}
              <div>{marker.position[0].toFixed(5)}, {marker.position[1].toFixed(5)}</div>
              <Link to={marker.to}>Open plant</Link>
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}

export default SiteMap;
