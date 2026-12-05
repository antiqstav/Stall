"use client";
import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import type { LatLng } from "@/domain/geo";
import { useLatest } from "@/lib/useLatest";
import { loadLeaflet, TILE_ATTRIBUTION, TILE_URL } from "./leaflet";

/** A map with one draggable pin. Tapping the map moves the pin. */
export function PinPicker({ value, onChange, className, recenterKey }: { value: LatLng; onChange: (p: LatLng) => void; className?: string; recenterKey?: number }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const pin = useRef<Leaflet.Marker | null>(null);
  const cb = useLatest(onChange);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadLeaflet()
      .then((L) => {
        if (cancelled || !el.current) return;
        const m = L.map(el.current, { center: [value.lat, value.lng], zoom: 18, zoomControl: true });
        m.attributionControl.setPrefix(false);
        L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTRIBUTION }).addTo(m);
        const marker = L.marker([value.lat, value.lng], {
          draggable: true,
          autoPan: true,
          title: "Bathroom location — drag to adjust",
          alt: "Bathroom location",
          icon: L.divIcon({ className: "stall-pin", html: '<div class="stall-pin-body"><span>+</span></div>', iconSize: [34, 34], iconAnchor: [17, 40] }),
        }).addTo(m);
        marker.on("add", () => {
          const e = marker.getElement();
          if (e) e.dataset.selected = "true";
        });
        const e = marker.getElement();
        if (e) e.dataset.selected = "true";
        marker.on("dragend", () => cb.current(marker.getLatLng()));
        m.on("click", (ev: Leaflet.LeafletMouseEvent) => {
          marker.setLatLng(ev.latlng);
          cb.current(ev.latlng);
        });
        map.current = m;
        pin.current = marker;
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m || !pin.current) return;
    pin.current.setLatLng([value.lat, value.lng]);
    m.setView([value.lat, value.lng], Math.max(m.getZoom(), 17));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recenterKey]);

  if (failed)
    return (
      <div className={className + " grid place-items-center bg-surface-2 text-center p-4 text-sm text-ink-2"} role="status">
        The map couldn&apos;t load. Your selected location is still set ({value.lat.toFixed(5)}, {value.lng.toFixed(5)}).
      </div>
    );
  return <div ref={el} className={className} role="application" aria-label="Map. Drag the pin or tap the map to set the bathroom location." />;
}
