"use client";

import type { ExpressionSpecification, GeoJSONSource, Map as MlMap, Marker } from "maplibre-gl";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Spot } from "@/lib/around";
import type { Route } from "@/lib/geo";
import type { Point } from "@/lib/types";
import { circle, turnBy, walker } from "@/lib/walk";

export type Avatar = { at: Point; heading: number; moving: boolean; accuracy: number };

type Props = {
  center: Point;
  avatar: Avatar;
  spots: Spot[];
  /** Tempat terdekat per jenis: papannya lebih besar dan memuat jarak. */
  nearest: Map<string, string>;
  selected: Spot | null;
  route: Route | null;
  /** Arah pandang saat memandu. null: peta bebas digeser. */
  guide: number | null;
  onPick: (s: Spot) => void;
  onPan: (center: Point) => void;
  icon: (s: Spot) => React.ReactNode;
};

type Ml = typeof import("maplibre-gl");
type Live = { map: MlMap; ml: Ml };

const line = (coords: [number, number][]) => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } }) as const;
const empty: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

const SKY = { "sky-color": "#86bfe4", "horizon-color": "#e6eff0", "fog-color": "#e9ece6", "sky-horizon-blend": 0.7, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.75 };
const LOOK = { pitch: 55, zoom: 16.2 };
const WALK = { pitch: 60, zoom: 18.1 };

/** Gedung dipendekkan saat memandu, supaya jalan dan penanda di belakangnya tetap tampak. */
const buildingHeight = (max: number): ExpressionSpecification => ["min", max, ["coalesce", ["get", "render_height"], 5]];

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function WalkMap({ center, avatar, spots, nearest, selected, route, guide, onPick, onPan, icon }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [failed, setFailed] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const [free, setFree] = useState(false);
  const start = useRef(center);
  const pan = useRef(onPan);
  pan.current = onPan;
  const target = useRef(avatar);
  target.current = avatar;
  const view = useRef({ guide, free });
  view.current = { guide, free };

  useEffect(() => {
    let m: MlMap | undefined;
    let gone = false;
    void import("maplibre-gl").then((ml) => {
      if (gone || !box.current) return;
      ml.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
      try {
        m = new ml.Map({
          container: box.current,
          style: "https://tiles.openfreemap.org/styles/positron",
          center: [start.current.lon, start.current.lat],
          ...LOOK,
          bearing: -20,
          maxPitch: 72,
          minZoom: 12,
          attributionControl: { compact: true },
        });
      } catch {
        return setFailed(true);
      }
      const map = m;
      map.addControl(new ml.NavigationControl({ visualizePitch: true }), "top-right");
      map.once("idle", () => {
        if (gone) return;
        setDrawn(true);
        // Keterangan sumber peta dilipat jadi tombol "i" supaya tidak menutupi peta kecil.
        box.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
      });
      map.on("moveend", (e) => {
        if (!("originalEvent" in e) || !e.originalEvent) return;
        const c = map.getCenter();
        pan.current({ lat: c.lat, lon: c.lng });
      });
      for (const type of ["dragstart", "rotatestart", "pitchstart"] as const) {
        map.on(type, (e) => { if ("originalEvent" in e && e.originalEvent && view.current.guide !== null) setFree(true); });
      }
      map.once("style.load", () => {
        dress(map);
        if (!gone) setLive({ map, ml });
      });
    }, () => setFailed(true));
    return () => {
      gone = true;
      m?.remove();
    };
  }, []);

  // Tokoh bergerak halus menuju posisi terbaru, karena GPS hanya memberi titik sesekali.
  useEffect(() => {
    if (!live) return;
    const { map } = live;
    let { at, heading } = target.current;
    let last = 0;
    let phase = 0;
    let drawnKey = "";
    let frame = requestAnimationFrame(function tick(now) {
      frame = requestAnimationFrame(tick);
      if (now - last < 50) return;
      const dt = Math.min(0.2, (now - last) / 1000);
      last = now;
      const t = target.current;
      const k = Math.min(1, dt * 5);
      const jump = Math.abs(t.at.lat - at.lat) + Math.abs(t.at.lon - at.lon) > 0.003;
      at = jump ? t.at : { lat: at.lat + (t.at.lat - at.lat) * k, lon: at.lon + (t.at.lon - at.lon) * k };
      heading += turnBy(heading, t.heading) * k;
      if (t.moving && !still()) phase += dt * 9;
      const perPx = (40_075_016 * Math.cos((at.lat * Math.PI) / 180)) / (512 * 2 ** map.getZoom());
      const size = Math.min(60, Math.max(3, perPx * 46));
      const key = `${at.lat.toFixed(6)}|${at.lon.toFixed(6)}|${heading.toFixed(0)}|${phase.toFixed(1)}|${size.toFixed(1)}`;
      if (key !== drawnKey) {
        drawnKey = key;
        map.getSource<GeoJSONSource>("tokoh")?.setData(walker(at, heading, size, t.moving ? Math.sin(phase) : 0));
        map.getSource<GeoJSONSource>("lingkar")?.setData(circle(at, Math.max(size * 0.45, Math.min(60, t.accuracy))));
      }
      const { guide: look, free: loose } = view.current;
      if (look !== null && !loose && !map.isMoving()) {
        const turn = turnBy(map.getBearing(), look);
        map.jumpTo({ center: [at.lon, at.lat], bearing: map.getBearing() + (Math.abs(turn) < 0.5 ? 0 : turn * Math.min(1, dt * 2.5)) });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [live]);

  const guiding = guide !== null;
  useEffect(() => {
    if (!live) return;
    const { map } = live;
    map.setPaintProperty("gedung-3d", "fill-extrusion-height", buildingHeight(guiding ? 14 : 90));
    map.setPaintProperty("gedung-3d", "fill-extrusion-opacity", guiding ? 0.72 : 0.9);
    setFree(false);
    const p = target.current.at;
    const h = map.getContainer().clientHeight;
    if (guiding) map.easeTo({ ...WALK, center: [p.lon, p.lat], bearing: view.current.guide ?? 0, padding: { top: h * 0.34, bottom: 0, left: 0, right: 0 }, duration: 1200 });
    else map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
  }, [live, guiding]);

  useEffect(() => {
    if (!live || guiding || selected) return;
    live.map.easeTo({ center: [center.lon, center.lat], ...LOOK, duration: 900 });
    // Memusatkan hanya saat titik tengahnya berganti, bukan setiap panduan selesai.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, center.lat, center.lon]);

  useEffect(() => {
    if (!live) return;
    const { map, ml } = live;
    map.getSource<GeoJSONSource>("rute")!.setData(line(route?.line ?? []));
    const end = route?.line.at(-1);
    map.getSource<GeoJSONSource>("sisa")!.setData(line(end && selected ? [end, [selected.lon, selected.lat]] : []));
    const beam = selected && circle(selected, 3.2);
    map.getSource<GeoJSONSource>("tiang")!.setData(beam ?? empty);
    if (!selected || view.current.guide !== null) return;
    const b = new ml.LngLatBounds();
    b.extend([target.current.at.lon, target.current.at.lat]).extend([selected.lon, selected.lat]);
    route?.line.forEach((p) => b.extend(p));
    map.fitBounds(b, { padding: { top: 90, bottom: 50, left: 60, right: 60 }, maxZoom: 17.4, pitch: 50, bearing: map.getBearing(), duration: 900 });
  }, [live, route, selected]);

  // Papan yang lebih dekat ke layar digambar di depan.
  const pins = useRef(new Set<Pin>());
  useEffect(() => {
    if (!live) return;
    const { map } = live;
    const sort = () => pins.current.forEach((p) => { p.marker.getElement().style.zIndex = String(p.boost + Math.max(0, Math.round(map.project(p.marker.getLngLat()).y))); });
    map.on("move", sort);
    sort();
    return () => { map.off("move", sort); };
  }, [live, spots]);

  if (failed) return <div className="map map-failed"><p>Peta 3D tidak bisa ditampilkan di browser ini. Daftar tempat dan petunjuk jalannya tetap bisa dipakai.</p></div>;
  const shown = selected && !spots.some((s) => s.id === selected.id) ? [...spots, selected] : spots;
  return (
    <>
      <div ref={box} className="map" role="region" aria-label="Peta 3D sekitar" />
      {live && shown.map((s) => (
        <SpotPin key={`${s.cat}${s.id}`} live={live} pins={pins.current} spot={s} on={selected?.id === s.id} dim={guiding && selected?.id !== s.id} near={nearest.get(s.id)} onPick={onPick}>{icon(s)}</SpotPin>
      ))}
      {guiding && free && <button className="btn btn-sign walk-follow" onClick={() => setFree(false)}>Ikuti lagi</button>}
      {!drawn && <p className="map-wait" role="status">Memuat peta 3D…</p>}
    </>
  );
}

type Pin = { marker: Marker; boost: number };

function SpotPin({ live, pins, spot, on, dim, near, onPick, children }: {
  live: Live; pins: Set<Pin>; spot: Spot; on: boolean; dim: boolean; near?: string; onPick: (s: Spot) => void; children: React.ReactNode;
}) {
  const [el] = useState(() => document.createElement("button"));
  const pick = useCallback(() => onPick(spot), [onPick, spot]);
  const pin = useRef<Pin | null>(null);

  useEffect(() => {
    const marker = new live.ml.Marker({ element: el, anchor: "bottom" }).setLngLat([spot.lon, spot.lat]).addTo(live.map);
    const p = { marker, boost: 0 };
    pin.current = p;
    pins.add(p);
    return () => {
      pins.delete(p);
      marker.remove();
    };
  }, [live, el, pins, spot.lat, spot.lon]);

  useEffect(() => {
    el.classList.add("post");
    el.dataset.cat = spot.cat;
    el.toggleAttribute("data-on", on);
    el.toggleAttribute("data-dim", dim);
    el.toggleAttribute("data-near", Boolean(near));
    el.setAttribute("aria-label", near ? `${spot.name}, ${near}` : spot.name);
    el.onclick = pick;
    (el as HTMLButtonElement).disabled = dim;
    if (pin.current) pin.current.boost = on ? 20_000 : near ? 10_000 : 0;
  }, [el, spot, on, dim, near, pick]);

  return createPortal(<><span className="post-sign">{children}{near && <b>{near}</b>}</span><i /></>, el);
}

/** Menyusun lapisan 3D di atas gaya peta dasar. */
function dress(map: MlMap) {
  const paint: [string, string, string][] = [
    ["background", "background-color", "#e9ece6"], ["water", "fill-color", "#a9d0e8"], ["park", "fill-color", "#c5dfb4"], ["landcover_wood", "fill-color", "#b9d7a6"],
  ];
  for (const [layer, prop, value] of paint) if (map.getLayer(layer)) map.setPaintProperty(layer, prop as "fill-color", value);
  if (map.getLayer("park")) map.setPaintProperty("park", "fill-opacity", 1);
  if (map.getLayer("building")) map.setLayoutProperty("building", "visibility", "none");
  // Nomor jalan membuat peta jalan kaki terlalu ramai.
  map.getStyle().layers.filter((l) => l.id.includes("shield")).forEach((l) => map.setLayoutProperty(l.id, "visibility", "none"));
  map.setSky(SKY);
  map.setLight({ anchor: "map", position: [1.3, 215, 40], intensity: 0.38, color: "#fff" });

  const labels = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
  const src = (id: string) => map.addSource(id, { type: "geojson", data: empty });
  ["rute", "sisa", "lingkar", "tiang", "tokoh"].forEach(src);

  map.addLayer({
    id: "gedung-3d", type: "fill-extrusion", source: "openmaptiles", "source-layer": "building", minzoom: 14, filter: ["!", ["has", "hide_3d"]],
    paint: {
      "fill-extrusion-color": ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 5], 0, "#e2ddd0", 30, "#d3d2cb", 120, "#b9c3c9"],
      "fill-extrusion-height": buildingHeight(90),
      "fill-extrusion-base": ["min", 8, ["coalesce", ["get", "render_min_height"], 0]],
      "fill-extrusion-opacity": 0.9,
    },
  }, labels);
  const round = { "line-cap": "round", "line-join": "round" } as const;
  const wide = (a: number, b: number): ExpressionSpecification => ["interpolate", ["linear"], ["zoom"], 14, a, 19, b];
  map.addLayer({ id: "rute-tepi", type: "line", source: "rute", layout: round, paint: { "line-color": "#ffffff", "line-width": wide(9, 26) } }, labels);
  map.addLayer({ id: "rute", type: "line", source: "rute", layout: round, paint: { "line-color": "#0b57d0", "line-width": wide(6, 19) } }, labels);
  map.addLayer({ id: "sisa", type: "line", source: "sisa", paint: { "line-color": "#0b57d0", "line-width": 5, "line-dasharray": [1, 1] } }, labels);
  map.addImage("panah", arrow(), { pixelRatio: 2 });
  map.addLayer({ id: "rute-panah", type: "symbol", source: "rute", minzoom: 15, layout: { "symbol-placement": "line", "symbol-spacing": 46, "icon-image": "panah", "icon-allow-overlap": true, "icon-ignore-placement": true, "icon-size": wide(0.6, 1.1) } }, labels);
  map.addLayer({ id: "lingkar", type: "fill", source: "lingkar", paint: { "fill-color": "#0b57d0", "fill-opacity": 0.22 } }, labels);
  map.addLayer({ id: "tiang", type: "fill-extrusion", source: "tiang", paint: { "fill-extrusion-color": "#ffc61a", "fill-extrusion-height": 26, "fill-extrusion-opacity": 0.6 } }, labels);
  map.addLayer({
    id: "tokoh", type: "fill-extrusion", source: "tokoh",
    paint: { "fill-extrusion-color": ["match", ["get", "part"], "badan", "#ffc61a", "ransel", "#f07d12", "#1d2226"], "fill-extrusion-base": ["get", "from"], "fill-extrusion-height": ["get", "to"] },
  }, labels);
}

/** Tanda > putih yang berjajar di sepanjang rute. */
function arrow() {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const x = c.getContext("2d")!;
  x.strokeStyle = "#fff";
  x.lineWidth = 6;
  x.lineCap = x.lineJoin = "round";
  x.beginPath();
  x.moveTo(11, 6);
  x.lineTo(22, 16);
  x.lineTo(11, 26);
  x.stroke();
  return x.getImageData(0, 0, 32, 32);
}
