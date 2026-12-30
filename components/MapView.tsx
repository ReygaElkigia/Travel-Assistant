"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { GeoJSONSource, Map as MlMap, Marker } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import type { Route } from "@/lib/geo";
import { isPhone } from "@/lib/light";
import { mapStyle } from "@/lib/map-style";
import type { Place, Point } from "@/lib/types";

type Props = {
  center: Point;
  me: Point | null;
  places: Place[];
  selected: Place | null;
  route: Route | null;
  follow: boolean;
  onPick: (p: Place) => void;
};

const line = (coords: [number, number][]) =>
  ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } }) as const;

export function MapView({ center, me, places, selected, route, follow, onPick }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MlMap | null>(null);
  const [failed, setFailed] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const lib = useRef<typeof import("maplibre-gl") | null>(null);
  const pins = useRef<Marker[]>([]);
  const dot = useRef<Marker | null>(null);
  const start = useRef(center);

  useEffect(() => {
    let m: MlMap | undefined;
    let gone = false;
    void Promise.all([import("maplibre-gl"), mapStyle(false)]).then(([ml, style]) => {
      if (gone || !box.current) return;
      lib.current = ml;
      ml.setWorkerUrl(`/maplibre/maplibre-gl-worker.mjs?v=${ml.getVersion()}`);
      try {
        m = new ml.Map({
          container: box.current,
          style,
          fadeDuration: 0,
          validateStyle: false,
          pixelRatio: Math.min(devicePixelRatio, isPhone() ? 1.5 : 2),
          center: [start.current.lon, start.current.lat],
          zoom: 13,
          attributionControl: { compact: true },
          cooperativeGestures: matchMedia("(max-width: 899px)").matches,
          locale: {
            "CooperativeGesturesHandler.MobileHelpText": "Geser peta dengan dua jari",
            "CooperativeGesturesHandler.WindowsHelpText": "Tahan Ctrl sambil menggulir untuk memperbesar peta",
          },
        });
      } catch {
        return setFailed(true);
      }
      m.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
      m.once("idle", () => !gone && setDrawn(true));
      m.once("style.load", () => {
        m!.addSource("rute", { type: "geojson", data: line([]) });
        m!.addLayer({ id: "rute-tepi", type: "line", source: "rute", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ffffff", "line-width": 10 } });
        m!.addLayer({ id: "rute", type: "line", source: "rute", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#0b57d0", "line-width": 6 } });
        if (!gone) setMap(m!);
      });
    }, () => setFailed(true));
    return () => {
      gone = true;
      m?.remove();
    };
  }, []);

  useEffect(() => {
    if (map && !route && !selected && !places.length) map.easeTo({ center: [center.lon, center.lat], zoom: 14 });
  }, [map, center.lat, center.lon, route, selected, places.length]);

  useEffect(() => {
    if (!map) return;
    const ml = lib.current!;
    pins.current.forEach((p) => p.remove());
    const shown = selected ? [selected] : places;
    pins.current = shown.map((p, i) => {
      const el = document.createElement("button");
      el.className = "pin";
      el.textContent = selected ? "" : String(i + 1);
      el.setAttribute("aria-label", p.name);
      el.onclick = () => onPick(p);
      return new ml.Marker({ element: el, anchor: "bottom" }).setLngLat([p.lon, p.lat]).addTo(map);
    });
  }, [map, places, selected, onPick]);

  useEffect(() => {
    if (!map) return;
    const ml = lib.current!;
    map.getSource<GeoJSONSource>("rute")!.setData(line(route?.line ?? []));
    const pts: [number, number][] = route ? route.line : selected ? [[selected.lon, selected.lat]] : places.map((p) => [p.lon, p.lat]);
    if (!pts.length) return;
    const b = new ml.LngLatBounds();
    pts.forEach((p) => b.extend(p));
    if (!route) b.extend([center.lon, center.lat]);
    map.fitBounds(b, { padding: { top: 60, bottom: 40, left: 50, right: 50 }, maxZoom: 16, duration: 600 });
    // Pusat peta tidak ikut memicu ulang saat pengguna berjalan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, route, selected, places]);

  useEffect(() => {
    if (!map || !me) return;
    if (!dot.current) {
      const el = document.createElement("div");
      el.className = "me";
      dot.current = new lib.current!.Marker({ element: el }).setLngLat([me.lon, me.lat]).addTo(map);
    } else dot.current.setLngLat([me.lon, me.lat]);
    if (follow) map.easeTo({ center: [me.lon, me.lat], zoom: Math.max(map.getZoom(), 16.5) });
  }, [map, me, follow]);

  if (failed) return <div className="map map-failed"><p>Peta tidak bisa ditampilkan di browser ini. Daftar tempat dan petunjuk rute tetap bisa dipakai.</p></div>;
  return (
    <>
      <div ref={box} className="map" role="region" aria-label="Peta" />
      {!drawn && <p className="map-wait" role="status">Memuat peta…</p>}
    </>
  );
}
