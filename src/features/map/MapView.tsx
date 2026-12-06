"use client";
import { useEffect, useRef } from "react";
import type * as Leaflet from "leaflet";
import Supercluster from "supercluster";
import type { BBox, LatLng } from "@/domain/geo";
import { isOutOfService } from "@/domain/liveStatus";
import { NEED_LABELS, NEED_STYLE, tileBBox, type NeedCell } from "@/domain/needZones";
import type { BathroomSummary } from "@/domain/types";
import { useLatest } from "@/lib/useLatest";
import { loadLeaflet, TILE_ATTRIBUTION, TILE_URL } from "./leaflet";

export type FlyRequest = { key: number; center: LatLng; zoom?: number; bbox?: BBox | null };

type Props = {
  initialCenter: LatLng;
  initialZoom: number;
  bathrooms: BathroomSummary[];
  selectedId: string | null;
  hoveredId: string | null;
  userLocation: LatLng | null;
  fly: FlyRequest | null;
  onSelect: (id: string) => void;
  onMoveEnd: (bbox: BBox, center: LatLng, zoom: number) => void;
  onReady: (bbox: BBox) => void;
  onError: (kind: "load" | "tiles") => void;
  /** Need-zone squares to shade, or null when the layer is off. */
  needCells?: NeedCell[] | null;
  /** Height of overlays covering the top of the map, in px, so popups pan clear of them. */
  topInset?: number;
  onNeedPopup?: (open: boolean) => void;
  className?: string;
  /** Lifts Leaflet's bottom controls (attribution must stay visible) above overlays such as the mobile sheet. */
  bottomInset?: string;
};

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function boundsToBBox(b: Leaflet.LatLngBounds): BBox {
  return { west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() };
}

/**
 * Interactive map. It never recenters on its own: it only moves when the
 * parent issues an explicit `fly` request (search, "use my location").
 */
export function MapView(props: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const L = useRef<typeof Leaflet | null>(null);
  const layer = useRef<Leaflet.LayerGroup | null>(null);
  const me = useRef<Leaflet.Marker | null>(null);
  const needLayer = useRef<Leaflet.LayerGroup | null>(null);
  /** What's drawn, and which square's popup is open, so a redraw doesn't close it. */
  const needDrawn = useRef("");
  const needOpen = useRef<string | null>(null);
  const latest = useLatest(props);

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    let loaded = 0;
    let failed = 0;
    loadLeaflet()
      .then((lib) => {
        if (cancelled || !el.current) return;
        L.current = lib;
        const m = lib.map(el.current, {
          center: [props.initialCenter.lat, props.initialCenter.lng],
          zoom: props.initialZoom,
          zoomControl: false,
          attributionControl: true,
          keyboard: true,
        });
        lib.control.zoom({ position: "bottomright" }).addTo(m);
        m.attributionControl.setPrefix(false);
        const tiles = lib.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTRIBUTION, crossOrigin: true });
        tiles.on("tileload", () => loaded++);
        tiles.on("tileerror", () => {
          failed++;
          if (failed >= 6 && loaded === 0) latest.current.onError("tiles");
        });
        tiles.addTo(m);
        needLayer.current = lib.layerGroup().addTo(m);
        layer.current = lib.layerGroup().addTo(m);
        m.on("moveend", () => {
          latest.current.onMoveEnd(boundsToBBox(m.getBounds()), m.getCenter(), m.getZoom());
          render();
        });
        map.current = m;
        render();
        renderNeeds();
        latest.current.onReady(boundsToBBox(m.getBounds()));
      })
      .catch(() => latest.current.onError("load"));
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function renderNeeds() {
    const lib = L.current;
    const group = needLayer.current;
    if (!lib || !group) return;
    const cells = latest.current.needCells ?? [];
    const keyOf = (c: NeedCell) => `${c.z}/${c.x}/${c.y}`;
    const sig = cells.map((c) => `${keyOf(c)}:${c.level}:${c.surge}`).join("|");
    if (sig === needDrawn.current) return;
    needDrawn.current = sig;
    const reopen = needOpen.current;
    group.clearLayers();
    for (const c of cells) {
      const b = tileBBox(c.z, c.x, c.y);
      const center = { lat: (b.north + b.south) / 2, lng: (b.east + b.west) / 2 };
      const title = c.level ? NEED_LABELS[c.level] : "Busier than usual";
      const lines = [
        c.level ? "Many people look for a bathroom around here, and few are listed nearby." : "",
        c.surge ? "More people than usual are looking here right now." : "",
      ].filter(Boolean);
      const html =
        `<div class="stall-need-pop"><p class="font-bold">${esc(title)}</p>` +
        lines.map((l) => `<p>${esc(l)}</p>`).join("") +
        `<a href="/add?near=${center.lat.toFixed(5)},${center.lng.toFixed(5)}">Know one? Add a bathroom here</a></div>`;
      const rect = lib
        .rectangle(
          [
            [b.south, b.west],
            [b.north, b.east],
          ],
          {
            stroke: c.surge,
            color: NEED_STYLE.stroke,
            weight: 2,
            dashArray: "5 4",
            fillColor: NEED_STYLE.fill,
            fillOpacity: c.level ? NEED_STYLE.opacity[c.level] : 0,
            interactive: true,
          },
        )
        // Pan so the popup clears the overlays along the top of the map (search bar, Need zones button).
        .bindPopup(html, { maxWidth: 260, autoPanPaddingTopLeft: lib.point(16, latest.current.topInset ?? 16) })
        .on("popupopen", () => {
          needOpen.current = keyOf(c);
          latest.current.onNeedPopup?.(true);
        })
        .on("popupclose", () => {
          if (needOpen.current === keyOf(c)) needOpen.current = null;
          latest.current.onNeedPopup?.(false);
        })
        .addTo(group);
      if (reopen === keyOf(c)) rect.openPopup();
    }
  }

  useEffect(() => {
    renderNeeds();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.needCells]);

  function render() {
    const lib = L.current;
    const m = map.current;
    const group = layer.current;
    if (!lib || !m || !group) return;
    const { bathrooms, selectedId, hoveredId, onSelect } = latest.current;
    group.clearLayers();
    const index = new Supercluster<{ id: string }>({ radius: 56, maxZoom: 16 });
    index.load(
      bathrooms.map((b) => ({ type: "Feature" as const, properties: { id: b.id }, geometry: { type: "Point" as const, coordinates: [b.lng, b.lat] } })),
    );
    const bounds = m.getBounds();
    const byId = new Map(bathrooms.map((b) => [b.id, b]));
    const clusters = index.getClusters([bounds.getWest() - 0.01, bounds.getSouth() - 0.01, bounds.getEast() + 0.01, bounds.getNorth() + 0.01], Math.round(m.getZoom()));
    for (const c of clusters) {
      const [lng, lat] = c.geometry.coordinates;
      const props = c.properties as { cluster?: boolean; point_count?: number; cluster_id?: number; id?: string };
      if (props.cluster) {
        const count = props.point_count ?? 0;
        const size = count < 10 ? 38 : count < 50 ? 46 : 54;
        const marker = lib.marker([lat, lng], {
          icon: lib.divIcon({ className: "", html: `<div class="stall-cluster" style="width:${size}px;height:${size}px">${count}</div>`, iconSize: [size, size] }),
          title: `${count} bathrooms — zoom in`,
          alt: `${count} bathrooms — zoom in`,
          keyboard: true,
        });
        marker.on("click", () => {
          const zoom = Math.min(index.getClusterExpansionZoom(props.cluster_id!), 18);
          m.flyTo([lat, lng], zoom, { duration: 0.4 });
        });
        group.addLayer(marker);
        continue;
      }
      const b = byId.get(props.id!);
      if (!b) continue;
      const selected = b.id === selectedId || b.id === hoveredId;
      const label = b.rating.count ? b.rating.average!.toFixed(1) : "•";
      const name = (b.label ? `${b.name}, ${b.label}` : b.name) + (isOutOfService(b.live) ? " (reported not usable right now)" : "");
      const marker = lib.marker([b.lat, b.lng], {
        icon: lib.divIcon({
          className: "stall-pin",
          html: `<div class="stall-pin-body"><span>${esc(label)}</span></div>`,
          iconSize: [34, 34],
          iconAnchor: [17, 40],
        }),
        title: name,
        alt: name,
        keyboard: true,
        zIndexOffset: selected ? 1000 : 0,
        riseOnHover: true,
      });
      marker.on("add", () => {
        const icon = marker.getElement();
        if (icon) {
          icon.dataset.selected = String(selected);
          icon.dataset.muted = String(b.listingStatus !== "active");
          icon.dataset.alert = String(isOutOfService(b.live));
        }
      });
      marker.on("click", () => onSelect(b.id));
      marker.on("keypress", (e: Leaflet.LeafletKeyboardEvent) => {
        if (e.originalEvent.key === "Enter" || e.originalEvent.key === " ") onSelect(b.id);
      });
      group.addLayer(marker);
    }
  }

  // Re-render pins when data or selection changes.
  useEffect(() => {
    render();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.bathrooms, props.selectedId, props.hoveredId]);

  // Explicit camera moves only.
  useEffect(() => {
    const m = map.current;
    if (!m || !props.fly) return;
    const { center, zoom, bbox } = props.fly;
    if (bbox) m.flyToBounds([[bbox.south, bbox.west], [bbox.north, bbox.east]], { duration: 0.6, maxZoom: 17 });
    else m.flyTo([center.lat, center.lng], zoom ?? Math.max(m.getZoom(), 15), { duration: 0.6 });
  }, [props.fly]);

  // Keep the selected pin visible without recentering if it's already on screen.
  useEffect(() => {
    const m = map.current;
    if (!m || !props.selectedId) return;
    const b = props.bathrooms.find((x) => x.id === props.selectedId);
    if (b && !m.getBounds().pad(-0.1).contains([b.lat, b.lng])) m.panTo([b.lat, b.lng], { animate: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.selectedId]);

  useEffect(() => {
    const lib = L.current;
    const m = map.current;
    if (!lib || !m) return;
    me.current?.remove();
    me.current = null;
    if (props.userLocation) {
      me.current = lib
        .marker([props.userLocation.lat, props.userLocation.lng], {
          icon: lib.divIcon({ className: "", html: '<div class="stall-me"></div>', iconSize: [18, 18] }),
          title: "Your location",
          alt: "Your location",
          interactive: false,
          keyboard: false,
        })
        .addTo(m);
    }
  }, [props.userLocation]);

  return (
    <div
      ref={el}
      className={props.className}
      // isolation keeps Leaflet's internal z-indexes below our own overlays.
      style={{ isolation: "isolate", ["--map-bottom-inset" as string]: props.bottomInset ?? "0px" }}
      role="region"
      aria-label="Map of bathrooms. The results list has the same places."
    />
  );
}
