import { useEffect, useRef } from "react";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import { t } from "../l10n/t";
import type { Lesson, Lot } from "../lib/types";
import { lessonKindLabel, lessonStatusLabel } from "../lib/labels";
import { pinForLesson, statusColor } from "../lib/lessonPins";
import { mapTileLayer } from "../lib/mapTiles";

/** CSS pin — avoids Leaflet default PNG URLs that break under Vite. */
function labelMarker(marker: L.Marker, name: string): L.Marker {
  const apply = () => marker.getElement()?.setAttribute("aria-label", name);
  marker.on("add", apply);
  apply();
  return marker;
}

function lotPinIcon() {
  return L.divIcon({
    className: "lot-pin",
    html: '<span class="lot-pin-dot"></span>',
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
}

function circleIcon(color: string, selected: boolean) {
  const size = selected ? 16 : 12;
  return L.divIcon({
    className: "ll-pin",
    html: `<span style="display:block;width:${size}px;height:${size}px;border-radius:50%;background:${color};border:2px solid #fff;box-shadow:0 0 0 ${selected ? 3 : 1}px ${color}"></span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

export function LessonMap({
  lessons,
  lots,
  names,
  selectedId,
  onSelect,
  layoutKey,
}: {
  lessons: Lesson[];
  lots: Lot[];
  names: Record<string, string>;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Bumps on calendar view/size changes so Leaflet remeasures. */
  layoutKey?: string | number;
}) {
  const host = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    if (!host.current || mapRef.current) return;
    const map = L.map(host.current, { scrollWheelZoom: false }).setView([39.8283, -98.5795], 4);
    const tiles = mapTileLayer();
    L.tileLayer(tiles.url, { attribution: tiles.attribution, subdomains: "abcd", maxZoom: 20 }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const invalidate = () => map.invalidateSize({ animate: false });
    window.addEventListener("resize", invalidate);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => invalidate()) : null;
    if (wrap.current && ro) ro.observe(wrap.current);
    if (host.current && ro) ro.observe(host.current);
    window.setTimeout(invalidate, 40);
    window.setTimeout(invalidate, 200);

    return () => {
      window.removeEventListener("resize", invalidate);
      ro?.disconnect();
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const t1 = window.setTimeout(() => map.invalidateSize({ animate: false }), 40);
    const t2 = window.setTimeout(() => map.invalidateSize({ animate: false }), 220);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [layoutKey]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    const bounds: L.LatLngExpression[] = [];

    for (const lot of lots) {
      if (lot.lat == null || lot.lng == null) continue;
      const ll: L.LatLngExpression = [Number(lot.lat), Number(lot.lng)];
      bounds.push(ll);
      labelMarker(L.marker(ll, { icon: lotPinIcon(), title: lot.name }), lot.name)
        .bindPopup(`<strong>${escapeHtml(lot.name)}</strong><br/>${escapeHtml(t("map.label.lot"))}`)
        .addTo(layer);
    }

    for (const lesson of lessons) {
      const pin = pinForLesson(lesson, lots);
      if (!pin) continue;
      const selected = selectedId === pin.lessonId;
      const color = statusColor(lesson.status);
      const ll: L.LatLngExpression = [pin.lat, pin.lng];
      bounds.push(ll);
      const student = lesson.student_id ? names[lesson.student_id] : "";
      const pinName = student || (lesson.kind ? lessonKindLabel(lesson.kind) : t("cal.label.lesson"));
      const m = labelMarker(L.marker(ll, { icon: circleIcon(color, selected), title: pinName, zIndexOffset: selected ? 500 : 0 }), pinName)
        .bindPopup(
          `<strong>${escapeHtml(pinName)}</strong><br/>${escapeHtml(names[lesson.instructor_id] || t("label.role.instructor"))}<br/>${escapeHtml(pin.label)} · ${escapeHtml(lessonStatusLabel(lesson.status))}`,
        )
        .addTo(layer);
      m.on("click", () => onSelectRef.current(pin.lessonId));
      if (selected) {
        m.openPopup();
        map.panTo(ll, { animate: true });
      }
    }

    if (bounds.length) map.fitBounds(L.latLngBounds(bounds).pad(0.35), { maxZoom: 14 });
    window.setTimeout(() => map.invalidateSize({ animate: false }), 60);
  }, [lessons, lots, names, selectedId]);

  const hasPins = lots.some((l) => l.lat != null) || lessons.some((l) => pinForLesson(l, lots));

  return (
    <div ref={wrap} className="ll-lesson-map">
      {!hasPins ? <div className="ll-map-empty">{t("map.empty.none")}</div> : null}
      <div
        ref={host}
        className="ll-lesson-map-canvas"
        role="application"
        aria-label={t("map.label.canvas")}
        title={t("map.label.canvas")}
      />
      <p className="muted ll-map-help">{t("map.hint.pins")}</p>
    </div>
  );
}

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
