import { useEffect, useMemo, useRef, useState } from "react";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import { t } from "../l10n/t";
import { geocodeAddress, type GeocodeHit } from "../lib/api";
import { mapTileLayer } from "../lib/mapTiles";
import { supabase } from "../lib/supabase";
import type { Lot } from "../lib/types";

/** CSS pin — avoids Leaflet default PNG URLs that break under Vite/Workers Builds. */
function pinIcon() {
  return L.divIcon({
    className: "lot-pin",
    html: '<span class="lot-pin-dot"></span>',
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
}

const DEFAULT_CENTER: L.LatLngExpression = [39.8283, -98.5795]; // continental US
const DEFAULT_ZOOM = 4;

async function geocode(q: string): Promise<GeocodeHit[]> {
  return geocodeAddress(supabase, q);
}

export function LotMap({
  lots,
  schoolCity,
  targetId,
  onPin,
}: {
  lots: Lot[];
  /** The lot the next click or address pick pins. Falls back to the default lot. */
  targetId?: string | null;
  schoolCity?: string | null;
  /** Persist a pin on the first lot without coords, or the default lot. */
  onPin: (lotId: string, lat: number, lng: number) => Promise<void>;
}) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const [query, setQuery] = useState(schoolCity?.trim() || "");
  const [hits, setHits] = useState<GeocodeHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const pinned = useMemo(() => lots.filter((l) => l.lat != null && l.lng != null), [lots]);
  const targetLot =
    lots.find((l) => l.id === targetId) ??
    lots.find((l) => l.is_default) ??
    lots.find((l) => l.lat == null || l.lng == null) ??
    lots[0] ??
    null;

  // Init map once
  useEffect(() => {
    if (!host.current || mapRef.current) return;
    const map = L.map(host.current, { scrollWheelZoom: false }).setView(DEFAULT_CENTER, DEFAULT_ZOOM);
    const tiles = mapTileLayer();
    L.tileLayer(tiles.url, {
      attribution: tiles.attribution,
      subdomains: "abcd",
      maxZoom: 20,
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    map.on("click", (e: L.LeafletMouseEvent) => {
      if (!targetLot) {
        setHint(t("lot.hint.addFirst"));
        return;
      }
      setHint(t("lot.hint.pinning", { name: targetLot.name }));
      void onPin(targetLot.id, e.latlng.lat, e.latlng.lng)
        .then(() => setHint(t("lot.hint.saved", { name: targetLot.name })))
        .catch((ex: Error) => setErr(ex.message));
    });

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
    // targetLot / onPin intentionally omitted — handlers read latest via closure refresh below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Refresh click handler when target lot changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.off("click");
    map.on("click", (e: L.LeafletMouseEvent) => {
      if (!targetLot) {
        setHint(t("lot.hint.addFirst"));
        return;
      }
      setHint(t("lot.hint.pinning", { name: targetLot.name }));
      void onPin(targetLot.id, e.latlng.lat, e.latlng.lng)
        .then(() => setHint(t("lot.hint.saved", { name: targetLot.name })))
        .catch((ex: Error) => setErr(ex.message));
    });
  }, [targetLot, onPin]);

  // Draw pins + fit bounds; geocode school city when nothing pinned
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    if (pinned.length) {
      const latLngs: L.LatLngExpression[] = [];
      for (const l of pinned) {
        const ll: L.LatLngExpression = [Number(l.lat), Number(l.lng)];
        latLngs.push(ll);
        const marker = L.marker(ll, { icon: pinIcon(), title: l.name });
        const namePin = () => marker.getElement()?.setAttribute("aria-label", l.name);
        marker.on("add", namePin);
        namePin();
        marker.bindPopup(`<strong>${escapeHtml(l.name)}</strong>`).addTo(layer);
      }
      map.fitBounds(L.latLngBounds(latLngs).pad(0.25), { maxZoom: 14 });
      return;
    }

    let cancelled = false;
    const city = schoolCity?.trim();
    if (city) {
      void geocode(city)
        .then((rows) => {
          if (cancelled || !rows[0]) {
            map.setView(DEFAULT_CENTER, DEFAULT_ZOOM);
            return;
          }
          map.setView([rows[0].lat, rows[0].lng], 12);
          setHint(t("lot.message.centered", { city, name: targetLot?.name ?? t("lot.word.aLot") }));
        })
        .catch(() => map.setView(DEFAULT_CENTER, DEFAULT_ZOOM));
    } else {
      map.setView(DEFAULT_CENTER, DEFAULT_ZOOM);
      setHint(t("lot.help.emptyMap"));
    }
    return () => {
      cancelled = true;
    };
  }, [pinned, schoolCity, targetLot?.id, targetLot?.name]);

  async function search() {
    const q = query.trim();
    if (!q) return;
    setBusy(true);
    setErr(null);
    setHits([]);
    try {
      const rows = await geocode(q);
      setHits(rows);
      if (!rows.length) setHint(t("lot.hint.noMatches"));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function pickHit(h: GeocodeHit) {
    const map = mapRef.current;
    if (!map) return;
    const lat = h.lat;
    const lng = h.lng;
    map.setView([lat, lng], 15);
    setHits([]);
    if (!targetLot) {
      setHint(t("lot.hint.addAgain"));
      return;
    }
    setHint(t("lot.hint.pinningAddress", { name: targetLot.name }));
    void onPin(targetLot.id, lat, lng)
      .then(() => setHint(t("lot.hint.saved", { name: targetLot.name })))
      .catch((ex: Error) => setErr(ex.message));
  }

  return (
    <div className="lot-map">
      <div className="lot-map-toolbar">
        <input
          aria-label={t("lot.label.searchAddress")}
          placeholder={schoolCity ? t("lot.placeholder.example", { city: schoolCity }) : t("lot.placeholder.address")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void search();
            }
          }}
        />
        <button type="button" className="btn sm primary" disabled={busy || !query.trim()} onClick={() => void search()}>
          {busy ? t("lot.button.searching") : t("lot.button.search")}
        </button>
      </div>
      {hits.length > 0 && (
        <ul className="lot-map-hits" role="listbox" aria-label={t("lot.label.addressMatches")}>
          {hits.map((h) => (
            <li key={`${h.lat},${h.lng},${h.label}`}>
              <button type="button" className="btn link" onClick={() => pickHit(h)}>
                {h.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div ref={host} className="lot-map-canvas" role="application" aria-label={t("lot.label.lotsMap")} title={t("lot.label.lotsMap")} />
      <p className="muted lot-map-help">{hint ?? (pinned.length ? t("lot.hint.drag") : t("lot.help.noPins"))}</p>
      {err && (
        <div className="alert bad" role="alert">
          {err}
        </div>
      )}
    </div>
  );
}

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
