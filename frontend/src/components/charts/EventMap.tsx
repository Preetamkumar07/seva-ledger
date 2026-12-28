import { useEffect, useRef } from "react";
import L from "leaflet";

export function EventMap({
  latitude,
  longitude,
  radiusMeters,
  label,
  volunteerLat,
  volunteerLng,
}: {
  latitude: number;
  longitude: number;
  radiusMeters: number;
  label: string;
  volunteerLat?: number | null;
  volunteerLng?: number | null;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    const map = L.map(containerRef.current).setView([latitude, longitude], 14);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    L.circle([latitude, longitude], {
      color: "#059669",
      fillColor: "#10b981",
      fillOpacity: 0.18,
      radius: radiusMeters,
    }).addTo(map);

    L.circleMarker([latitude, longitude], {
      radius: 8,
      color: "#0f172a",
      fillColor: "#059669",
      fillOpacity: 1,
    })
      .addTo(map)
      .bindPopup(`<b>Event Site:</b> ${label}<br/>Allowed Radius: ${radiusMeters}m`)
      .openPopup();

    if (volunteerLat != null && volunteerLng != null) {
      L.circleMarker([volunteerLat, volunteerLng], {
        radius: 7,
        color: "#ffffff",
        fillColor: "#0284c7",
        fillOpacity: 1,
      })
        .addTo(map)
        .bindPopup("Your Recorded Position");
    }

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [latitude, longitude, radiusMeters, label, volunteerLat, volunteerLng]);

  return (
    <div
      ref={containerRef}
      className="h-64 w-full rounded-xl border border-slate-200 overflow-hidden z-0"
    />
  );
}
