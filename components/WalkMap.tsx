"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { ExpressionSpecification, GeoJSONSource, Map as MlMap, Marker } from "maplibre-gl";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { STREET_FOV, type Look } from "@/components/StreetView";
import type { Spot } from "@/lib/around";
import { distance, type Route } from "@/lib/geo";
import { CityLayer } from "@/lib/city/layer";
import { aerial } from "@/lib/city/photo";
import { CityScene } from "@/lib/city/scene";
import { isPhone } from "@/lib/light";
import { mapStyle } from "@/lib/map-style";
import type { Point } from "@/lib/types";
import type { Pose } from "@/lib/motion";
import { bearing, circle, move, passed, pointAt, turnBy, type Track } from "@/lib/walk";
import { WalkerLayer } from "@/lib/walker-layer";

type Props = {
  center: Point;
  /** Kode negara, untuk memilih foto udara dan warna gedungnya. */
  cc: string;
  /** Posisi pengguna saat ini, dibaca setiap gambar. */
  pose: () => Pose;
  spots: Spot[];
  /** Tempat terdekat per jenis: papannya lebih besar dan memuat jarak. */
  nearest: Map<string, string>;
  selected: Spot | null;
  route: Route | null;
  track: Track | null;
  /** Sejauh mana rute sudah dilewati, dalam meter. null: tidak sedang memandu. */
  along: number | null;
  /** Melihat dari setinggi mata, bukan dari atas. */
  street: boolean;
  look: Look;
  onPick: (s: Spot) => void;
  onPan: (center: Point) => void;
  icon: (s: Spot) => React.ReactNode;
};

type Ml = typeof import("maplibre-gl");
type Live = { map: MlMap; ml: Ml; walker: WalkerLayer; city: CityLayer };

const line = (coords: [number, number][]) => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } }) as const;
const empty: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

const SKY = { "sky-color": "#86bfe4", "horizon-color": "#e6eff0", "fog-color": "#e9ece6", "sky-horizon-blend": 0.7, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.75 };
const LOOK = { pitch: 55, zoom: 16.2 };
const WALK = { pitch: 57, zoom: 18.1 };
/** Kerapatan gambar di HP, dari yang biasa sampai yang paling ringan. Diturunkan sendiri kalau gambarnya tersendat. */
const SHARP = [1.5, 1.2, 1];

/** Gedung dipendekkan saat memandu, supaya jalan dan penanda di belakangnya tetap tampak. */
const buildingHeight = (max: number): ExpressionSpecification => ["min", max, ["coalesce", ["get", "render_height"], 5]];

/** Tinggi mata, dan jarak titik yang dipandang, dalam meter. */
const EYE = 2;
const GAZE = 20;
/** Papan sejauh ini masih digambar di street view. */
const SIGHT = 160;

/** Kamera yang berdiri di satu titik dan memandang ke satu arah. */
function eye({ map, ml }: Live, at: Point, view: number, tilt: number) {
  const r = (view * Math.PI) / 180;
  const t = (tilt * Math.PI) / 180;
  const to = move(at, Math.sin(r) * Math.cos(t) * GAZE, Math.cos(r) * Math.cos(t) * GAZE);
  map.jumpTo(map.calculateCameraOptionsFromTo(new ml.LngLat(at.lon, at.lat), EYE, new ml.LngLat(to.lon, to.lat), EYE + Math.sin(t) * GAZE));
}

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export const WalkMap = memo(function WalkMap({ center, cc, pose, spots, nearest, selected, route, track, along, street, look, onPick, onPan, icon }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [failed, setFailed] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const [free, setFree] = useState(false);
  const [detail, setDetail] = useState({ loading: false, offer: false });
  const scene = useRef<CityScene | null>(null);
  const start = useRef(center);
  const pan = useRef(onPan);
  pan.current = onPan;
  const guiding = along !== null;
  const view = useRef({ guiding, free, street });
  view.current = { guiding, free, street };

  useEffect(() => {
    let m: MlMap | undefined;
    let gone = false;
    void Promise.all([import("maplibre-gl"), mapStyle(true)]).then(([ml, style]) => {
      if (gone || !box.current) return;
      ml.setWorkerUrl(`/maplibre/maplibre-gl-worker.mjs?v=${ml.getVersion()}`);
      try {
        m = new ml.Map({
          container: box.current,
          style,
          fadeDuration: 0,
          crossSourceCollisions: false,
          validateStyle: false,
          center: [start.current.lon, start.current.lat],
          ...LOOK,
          bearing: -20,
          maxPitch: 72,
          // Layar HP yang sangat rapat tidak perlu digambar penuh: gerakannya jadi lebih lancar.
          pixelRatio: Math.min(devicePixelRatio, isPhone() ? SHARP[0] : 2),
          minZoom: 12,
          attributionControl: false,
        });
      } catch {
        return setFailed(true);
      }
      const map = m;
      map.addControl(new ml.NavigationControl({ visualizePitch: true }), "top-right");
      map.once("idle", () => {
        if (gone) return;
        setDrawn(true);
      });
      map.on("moveend", (e) => {
        if (!("originalEvent" in e) || !e.originalEvent) return;
        const c = map.getCenter();
        pan.current({ lat: c.lat, lon: c.lng });
      });
      for (const type of ["dragstart", "rotatestart", "pitchstart"] as const) {
        map.on(type, (e) => { if ("originalEvent" in e && e.originalEvent && view.current.guiding) setFree(true); });
      }
      map.once("style.load", () => {
        const walker = new WalkerLayer(ml);
        const city = new CityLayer(ml);
        dress(map, walker, city);
        if (!gone) setLive({ map, ml, walker, city });
      });
    }, () => setFailed(true));
    return () => {
      gone = true;
      m?.remove();
    };
  }, []);

  // Foto udara, gedung asli, dan keterangan sumbernya mengikuti negara tujuan.
  useEffect(() => {
    if (!live) return;
    const { map, ml, city } = live;
    const air = aerial(cc);
    const credit = new ml.AttributionControl({ compact: true, customAttribution: ["Gedung: Overture Maps", ...(air ? [air.credit] : []), ...(cc === "JP" ? ["Project PLATEAU"] : [])] });
    map.addControl(credit);
    // Keterangan sumber peta dilipat jadi tombol "i" supaya tidak menutupi peta kecil.
    const fold = () => map.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
    map.once("idle", fold);
    ground(map, cc);
    const s = (scene.current = new CityScene(map, city, cc, (d) => setDetail((old) => (old.loading === d.loading && old.offer === d.offer ? old : d))));
    const check = () => {
      const { guiding: led, free: loose, street: low } = view.current;
      if (low && look.covered) return;
      const c = map.getCenter();
      if (low || (led && !loose)) s.look(pose().at);
      else if (map.getZoom() > 14.8 && !map.isMoving()) s.look({ lat: c.lat, lon: c.lng });
    };
    const timer = setInterval(check, 700);
    return () => {
      clearInterval(timer);
      map.off("idle", fold);
      s.close();
      scene.current = null;
      setDetail({ loading: false, offer: false });
      // Saat halaman ditutup, petanya sudah dibuang lebih dulu.
      if (!map.style) return;
      map.removeControl(credit);
      city.clear();
      map.setFilter("gedung-3d", ["!", ["has", "hide_3d"]]);
    };
  }, [live, cc, pose, look]);

  // Gedung yang menutupi rute di depan pengguna dibuat tembus pandang.
  useEffect(() => {
    if (!live) return;
    const from = along ?? 0;
    const reach = track ? (along === null ? track.total : Math.min(track.total - from, 110)) : 0;
    live.city.way = track && reach > 0 ? Array.from({ length: 9 }, (_, i) => pointAt(track, from + (reach * i) / 8).at) : [pose().at];
    live.city.gap = track ? 3.5 : 14;
    live.map.triggerRepaint();
  }, [live, track, along, pose, street, center.lat, center.lon]);

  // Tokoh dan kamera digerakkan bersama di setiap gambar layar.
  useEffect(() => {
    if (!live) return;
    const { map, walker } = live;
    let { at, heading } = pose();
    let last = 0;
    let gaze = "";
    // Berjalan kaki sudah tampak mulus dengan 30 gambar per detik. Di HP itu menghemat separuh kerja dan baterai.
    const phone = isPhone();
    const gap = phone ? 30 : 12;
    let sharp = 0;
    let slow = 0;
    let frame = requestAnimationFrame(function tick(now) {
      frame = requestAnimationFrame(tick);
      const { guiding: led, free: loose, street: low } = view.current;
      // Di balik foto, petanya tidak terlihat. Saat tidak memandu, tokohnya cukup diperiksa sesekali.
      if (now - last < (led || low ? gap : 100) || (low && look.covered)) return;
      if (phone && led && sharp < SHARP.length - 1) {
        slow = Math.max(0, slow + (now - last > 46 && now - last < 400 ? 1 : -1));
        if (slow > 25) {
          slow = 0;
          live.city.shadows = false;
          map.setPixelRatio(Math.min(devicePixelRatio, SHARP[++sharp]));
        }
      }
      const dt = Math.min(0.2, (now - last) / 1000);
      last = now;
      const t = pose();
      const jump = Math.abs(t.at.lat - at.lat) + Math.abs(t.at.lon - at.lon) > 0.003;
      const k = jump ? 1 : 1 - Math.exp(-dt * 9);
      at = { lat: at.lat + (t.at.lat - at.lat) * k, lon: at.lon + (t.at.lon - at.lon) * k };
      const off = turnBy(heading, t.heading);
      heading += off * (1 - Math.exp(-dt * (4 + Math.abs(off) / 10)));

      if (low) {
        const key = [at.lat.toFixed(7), at.lon.toFixed(7), (heading + look.yaw).toFixed(2), look.tilt.toFixed(2)].join();
        if (key !== gaze) eye(live, at, heading + look.yaw, look.tilt);
        if (key !== gaze) hide(pins.current, at, heading + look.yaw);
        gaze = key;
        return;
      }
      gaze = "";

      const perPx = (40_075_016 * Math.cos((at.lat * Math.PI) / 180)) / (512 * 2 ** map.getZoom());
      const size = Math.min(60, Math.max(3, perPx * 46));
      const ring = Math.max(size * 0.45, Math.min(60, t.accuracy));
      const swing = still() ? 0 : walker.swing + (Math.min(1, t.speed / 1.1) - walker.swing) * (1 - Math.exp(-dt * 7));
      const phase = walker.phase + Math.min(9, (t.speed / 0.7) * Math.PI) * dt;
      const moved =
        Math.abs(at.lat - walker.at.lat) + Math.abs(at.lon - walker.at.lon) > 2e-8 || Math.abs(turnBy(heading, walker.heading)) > 0.05 ||
        Math.abs(size - walker.size) > 0.01 || Math.abs(ring - walker.ring) > 0.05 || swing > 0.01 || walker.swing > 0.01;
      if (moved) {
        Object.assign(walker, { at, heading, size, ring: walker.ring ? walker.ring + (ring - walker.ring) * (1 - Math.exp(-dt * 4)) : ring, phase, swing: swing < 0.01 ? 0 : swing });
        map.triggerRepaint();
      }
      if (!led || loose || map.isMoving()) return;
      const turn = turnBy(map.getBearing(), heading);
      const c = map.getCenter();
      if (!moved && Math.abs(turn) < 0.3) return;
      map.jumpTo({ center: moved ? [at.lon, at.lat] : c, bearing: map.getBearing() + (Math.abs(turn) < 0.3 ? 0 : turn * (1 - Math.exp(-dt * (1.8 + Math.abs(turn) / 20)))) });
    });
    return () => cancelAnimationFrame(frame);
  }, [live, pose, look]);

  // Masuk dan keluar dari street view.
  const was = useRef(false);
  useEffect(() => {
    if (!live || street === was.current) return;
    was.current = street;
    const { map, walker } = live;
    map.stop();
    dressStreet(map, street);
    walker.hidden = street;
    if (street) {
      map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
      map.setMaxZoom(24);
      map.setMaxPitch(140);
      map.setCenterClampedToGround(false);
      map.setVerticalFieldOfView(STREET_FOV);
      map.keyboard.disable();
      return;
    }
    const { at, heading } = pose();
    map.setVerticalFieldOfView(36.87);
    map.jumpTo({ center: [at.lon, at.lat], elevation: 0, zoom: 17.4, pitch: WALK.pitch, bearing: heading });
    map.setCenterClampedToGround(true);
    map.setMaxPitch(72);
    map.setMaxZoom(22);
    map.keyboard.enable();
    hide(pins.current, null, 0);
  }, [live, street, pose]);

  useEffect(() => {
    if (!live || street) return;
    const { map } = live;
    map.setPaintProperty("gedung-3d", "fill-extrusion-height", buildingHeight(guiding ? 9 : 90));
    // Nama jalan sudah ada di petunjuk belokannya. Menata tulisannya terus-menerus terlalu berat untuk HP.
    if (isPhone()) for (const l of map.getStyle().layers) if (l.type === "symbol") map.setLayoutProperty(l.id, "visibility", guiding ? "none" : "visible");
    setFree(false);
    const { at: p, heading } = pose();
    const h = map.getContainer().clientHeight;
    if (guiding) map.easeTo({ ...WALK, center: [p.lon, p.lat], bearing: heading, padding: { top: h * 0.34, bottom: 0, left: 0, right: 0 }, duration: 1200 });
    else map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
  }, [live, guiding, pose, street]);

  useEffect(() => {
    if (!live || guiding || selected || street) return;
    live.map.easeTo({ center: [center.lon, center.lat], ...LOOK, duration: 900 });
    // Memusatkan hanya saat titik tengahnya berganti, bukan setiap panduan selesai.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, center.lat, center.lon, street]);

  useEffect(() => {
    if (!live) return;
    const { map, ml } = live;
    map.getSource<GeoJSONSource>("rute")!.setData(line(route?.line ?? []));
    const end = route?.line.at(-1);
    map.getSource<GeoJSONSource>("sisa")!.setData(line(end && selected ? [end, [selected.lon, selected.lat]] : []));
    const beam = selected && circle(selected, 3.2);
    map.getSource<GeoJSONSource>("tiang")!.setData(beam ?? empty);
    if (!selected || view.current.guiding || street) return;
    const b = new ml.LngLatBounds();
    const { at } = pose();
    b.extend([at.lon, at.lat]).extend([selected.lon, selected.lat]);
    route?.line.forEach((p) => b.extend(p));
    map.fitBounds(b, { padding: { top: 90, bottom: 50, left: 60, right: 60 }, maxZoom: 17.4, pitch: 50, bearing: map.getBearing(), duration: 900 });
  }, [live, route, selected, pose, street]);

  // Bagian rute yang sudah dilewati menjadi abu-abu.
  useEffect(() => {
    live?.map.getSource<GeoJSONSource>("lewat")!.setData(line(track && along ? passed(track, along) : []));
  }, [live, track, along]);

  // Papan yang lebih dekat ke layar digambar di depan.
  const pins = useRef(new Set<Pin>());
  useEffect(() => {
    if (!live) return;
    const { map } = live;
    let sorted = 0;
    const sort = () => {
      if (performance.now() - sorted < 150) return;
      sorted = performance.now();
      pins.current.forEach((p) => { p.marker.getElement().style.zIndex = String(p.boost + Math.max(0, Math.round(map.project(p.marker.getLngLat()).y))); });
    };
    map.on("move", sort);
    sort();
    return () => { map.off("move", sort); };
  }, [live, spots]);

  if (failed) return <div className="map map-failed"><p>Peta 3D tidak bisa ditampilkan di browser ini. Daftar tempat dan petunjuk jalannya tetap bisa dipakai.</p></div>;
  const all = selected && !spots.some((s) => s.id === selected.id) ? [...spots, selected] : spots;
  // Saat memandu, papan lain cukup yang terdekat per jenis.
  const shown = guiding ? all.filter((s) => s.id === selected?.id || nearest.has(s.id)) : all;
  return (
    <>
      <div ref={box} className="map" role="region" aria-label="Peta 3D sekitar" />
      {live && shown.map((s) => (
        <SpotPin key={`${s.cat}${s.id}`} live={live} pins={pins.current} spot={s} on={selected?.id === s.id} dim={guiding && selected?.id !== s.id} near={nearest.get(s.id)} onPick={onPick}>{icon(s)}</SpotPin>
      ))}
      {guiding && free && !street && <button className="btn btn-sign walk-follow" onClick={() => setFree(false)}>Ikuti lagi</button>}
      {drawn && detail.offer && !street && (
        <button className="btn city-photo" onClick={() => scene.current?.allowPhotos()}>Foto gedung asli <small>± 8 MB</small></button>
      )}
      {drawn && detail.loading && !street && <p className="map-wait city-photo" role="status">Memuat foto gedung…</p>}
      {!drawn && <p className="map-wait" role="status">Memuat peta 3D…</p>}
    </>
  );
});

type Pin = { marker: Marker; boost: number; on: boolean };

/** Di street view, papan yang jauh atau di belakang pengguna disembunyikan. at null: tampilkan semua. */
function hide(pins: Set<Pin>, at: Point | null, view: number) {
  pins.forEach((p) => {
    const { lat, lng: lon } = p.marker.getLngLat();
    const out = at && ((!p.on && distance(at, { lat, lon }) > SIGHT) || Math.abs(turnBy(view, bearing(at, { lat, lon }))) > 60);
    p.marker.getElement().toggleAttribute("data-out", Boolean(out));
  });
}

function SpotPin({ live, pins, spot, on, dim, near, onPick, children }: {
  live: Live; pins: Set<Pin>; spot: Spot; on: boolean; dim: boolean; near?: string; onPick: (s: Spot) => void; children: React.ReactNode;
}) {
  const [el] = useState(() => document.createElement("button"));
  const pick = useCallback(() => onPick(spot), [onPick, spot]);
  const pin = useRef<Pin | null>(null);

  useEffect(() => {
    const marker = new live.ml.Marker({ element: el, anchor: "bottom" }).setLngLat([spot.lon, spot.lat]).addTo(live.map);
    const p = { marker, boost: 0, on: false };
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
    if (pin.current) Object.assign(pin.current, { boost: on ? 20_000 : near ? 10_000 : 0, on });
  }, [el, spot, on, dim, near, pick]);

  return createPortal(<><span className="post-sign">{children}{near && <b>{near}</b>}</span><i /></>, el);
}

/** Menyusun lapisan 3D di atas gaya peta dasar. */
function dress(map: MlMap, walker: WalkerLayer, city: CityLayer) {
  const paint: [string, string, string][] = [
    ["background", "background-color", "#dcd8cc"], ["water", "fill-color", "#a9d0e8"], ["park", "fill-color", "#c5dfb4"], ["landcover_wood", "fill-color", "#b9d7a6"],
  ];
  for (const [layer, prop, value] of paint) if (map.getLayer(layer)) map.setPaintProperty(layer, prop as "fill-color", value);
  if (map.getLayer("park")) map.setPaintProperty("park", "fill-opacity", 1);
  if (map.getLayer("building")) map.setLayoutProperty("building", "visibility", "none");
  // Nomor jalan membuat peta jalan kaki terlalu ramai.
  map.getStyle().layers.filter((l) => l.id.includes("shield")).forEach((l) => map.setLayoutProperty(l.id, "visibility", "none"));
  map.setSky(SKY);
  map.setLight({ anchor: "map", position: [1.3, 215, 40], intensity: 0.38, color: "#fff" });

  const labels = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
  // Tanpa batas ini, garis rute dipecah menjadi belasan petak yang digambar satu per satu.
  const src = (id: string) => map.addSource(id, { type: "geojson", data: empty, maxzoom: 14 });
  ["rute", "sisa", "lewat", "tiang"].forEach(src);

  streets(map, labels);
  map.addLayer({
    id: "gedung-3d", type: "fill-extrusion", source: "openmaptiles", "source-layer": "building", minzoom: 14, filter: ["!", ["has", "hide_3d"]],
    paint: {
      "fill-extrusion-color": ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 5], 0, "#e2ddd0", 30, "#d3d2cb", 120, "#b9c3c9"],
      "fill-extrusion-height": buildingHeight(90),
      "fill-extrusion-base": ["min", 8, ["coalesce", ["get", "render_min_height"], 0]],
      // Gedung tembus pandang digambar dua kali oleh kartu grafis, jadi dibuat padat.
      "fill-extrusion-opacity": 1,
    },
  }, labels);
  const round = { "line-cap": "round", "line-join": "round" } as const;
  const wide = (a: number, b: number): ExpressionSpecification => ["interpolate", ["linear"], ["zoom"], 14, a, 19, b];
  map.addLayer({ id: "rute-tepi", type: "line", source: "rute", layout: round, paint: { "line-color": "#ffffff", "line-width": wide(9, 26) } }, labels);
  map.addLayer({ id: "rute", type: "line", source: "rute", layout: round, paint: { "line-color": "#0b57d0", "line-width": wide(6, 19) } }, labels);
  map.addLayer({ id: "sisa", type: "line", source: "sisa", paint: { "line-color": "#0b57d0", "line-width": 5, "line-dasharray": [1, 1] } }, labels);
  map.addImage("panah", arrow(), { pixelRatio: 2 });
  map.addLayer({ id: "rute-panah", type: "symbol", source: "rute", minzoom: 15, layout: { "symbol-placement": "line", "symbol-spacing": 46, "icon-image": "panah", "icon-allow-overlap": true, "icon-ignore-placement": true, "icon-size": wide(0.6, 1.1) } }, labels);
  map.addLayer({ id: "lewat", type: "line", source: "lewat", layout: round, paint: { "line-color": "#9aa3a8", "line-width": wide(6, 19) } }, labels);
  map.addLayer(city, labels);
  map.addLayer({ id: "tiang", type: "fill-extrusion", source: "tiang", paint: { "fill-extrusion-color": "#ffc61a", "fill-extrusion-height": 26, "fill-extrusion-opacity": 0.6 } }, labels);
  map.addLayer(walker, labels);
}

/** Jalan digambar selebar aslinya: trotoar, aspal, lalu garis tengahnya. */
function streets(map: MlMap, before?: string) {
  const perMeter = 512 / (40_075_016.686 * Math.cos((map.getCenter().lat * Math.PI) / 180));
  const main: [string, number][] = [["motorway", 14], ["trunk", 12], ["primary", 11], ["secondary", 9], ["tertiary", 7.5], ["minor", 5.5], ["service", 3.5], ["track", 3]];
  const wide = (more: number, foot = false): ExpressionSpecification => {
    const at = (z: number): ExpressionSpecification => {
      const k = perMeter * 2 ** z;
      return foot
        ? ["*", k, ["match", ["get", "subclass"], "pedestrian", 5, 2]]
        : ["*", k, ["+", more, ["match", ["get", "class"], ...main.flat(), 5]]] as unknown as ExpressionSpecification;
    };
    return ["interpolate", ["exponential", 2], ["zoom"], 13, foot ? 0.4 : 1, 16, at(16), 23, at(23)] as unknown as ExpressionSpecification;
  };
  const road: ExpressionSpecification = ["all", ["match", ["get", "class"], main.map(([c]) => c), true, false], ["!=", ["get", "brunnel"], "tunnel"]];
  const base = { type: "line", source: "openmaptiles", "source-layer": "transportation" } as const;
  const layout = { "line-cap": "round", "line-join": "round" } as const;
  // Rumput dan taman di dalam kota, yang tidak ada di gaya peta dasarnya.
  map.addLayer({ id: "rumput", type: "fill", source: "openmaptiles", "source-layer": "landcover", minzoom: 14, filter: ["match", ["get", "class"], ["grass", "wetland"], true, false], paint: { "fill-color": "#b9d3a2" } }, before);
  map.addLayer({ id: "alun-alun", type: "fill", source: "openmaptiles", "source-layer": "transportation", minzoom: 14.5, filter: ["all", ["==", ["geometry-type"], "Polygon"], ["==", ["get", "class"], "path"]], paint: { "fill-color": "#cfc4b0" } }, before);
  map.addLayer({ ...base, id: "jalan-kaki", minzoom: 14, layout, filter: ["all", ["==", ["get", "class"], "path"], ["!=", ["get", "brunnel"], "tunnel"]], paint: { "line-color": ["match", ["get", "subclass"], "steps", "#b9ab95", "#cbbfa9"], "line-width": wide(0, true) } }, before);
  map.addLayer({ ...base, id: "jalan-trotoar", minzoom: 14.5, layout, filter: ["all", road, ["match", ["get", "class"], ["service", "track", "motorway"], false, true]], paint: { "line-color": "#c3bfb4", "line-width": wide(3.6) } }, before);
  map.addLayer({ ...base, id: "jalan-aspal", layout, filter: road, paint: { "line-color": ["match", ["get", "class"], ["service", "track"], "#9b9b97", "#85888a"], "line-width": wide(0) } }, before);
  map.addLayer({
    ...base, id: "jalan-garis", minzoom: 16.5, filter: ["all", ["match", ["get", "class"], ["trunk", "primary", "secondary", "tertiary"], true, false], ["!=", ["get", "brunnel"], "tunnel"]],
    paint: { "line-color": "#f2f1ea", "line-width": ["interpolate", ["exponential", 2], ["zoom"], 16.5, 0.6, 20, 0.16 * perMeter * 2 ** 20], "line-dasharray": [16, 16] },
  }, before);
}

const DRAWN = ["jalan-kaki", "jalan-trotoar", "jalan-aspal", "jalan-garis"];
/** Memasang foto udara sebagai tanah kalau negaranya menyediakan. Jalannya sudah terlihat di foto itu. */
function ground(map: MlMap, cc: string) {
  if (map.getLayer("foto-udara")) map.removeLayer("foto-udara");
  if (map.getSource("foto-udara")) map.removeSource("foto-udara");
  const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  const air = saving ? undefined : aerial(cc);
  if (air) {
    map.addSource("foto-udara", { type: "raster", tiles: [air.url], tileSize: 256, minzoom: 14, maxzoom: isPhone() ? Math.min(18, air.zoom) : air.zoom });
    map.addLayer({ id: "foto-udara", type: "raster", source: "foto-udara", minzoom: 14, paint: { "raster-fade-duration": 0, "raster-brightness-min": 0.05 } }, "jalan-kaki");
  }
  for (const id of DRAWN) map.setLayoutProperty(id, "visibility", air ? "none" : "visible");
}

/** Di street view gedung tampil setinggi aslinya dan berjendela. Tulisan peta disembunyikan karena terbaring di jalan. */
function dressStreet(map: MlMap, on: boolean) {
  if (!map.hasImage("jendela")) map.addImage("jendela", windows(), { pixelRatio: 1 });
  map.setPaintProperty("gedung-3d", "fill-extrusion-pattern", on ? "jendela" : undefined);
  map.setPaintProperty("gedung-3d", "fill-extrusion-height", on ? ["coalesce", ["get", "render_height"], 5] : buildingHeight(90));
  map.setPaintProperty("gedung-3d", "fill-extrusion-base", on ? ["coalesce", ["get", "render_min_height"], 0] : ["min", 8, ["coalesce", ["get", "render_min_height"], 0]]);
  map.setLayoutProperty("tiang", "visibility", on ? "none" : "visible");
  for (const l of map.getStyle().layers) {
    if (l.type !== "symbol") continue;
    map.setLayoutProperty(l.id, "visibility", on ? "none" : "visible");
  }
}

/** Sepetak dinding dengan empat jendela, diulang di seluruh gedung. */
function windows() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d")!;
  const box = (color: string, ...at: [number, number, number, number]) => {
    x.fillStyle = color;
    x.fillRect(...at);
  };
  box("#d9d3c4", 0, 0, 128, 128);
  box("#cbc4b4", 0, 56, 128, 3);
  box("#cbc4b4", 0, 115, 128, 3);
  for (const [i, j] of [[0, 0], [64, 0], [0, 59], [64, 59]]) {
    box("#f0ece1", i + 15, j + 10, 34, 38);
    box("#6f8a99", i + 18, j + 13, 28, 32);
    box("#8fa9b6", i + 18, j + 13, 28, 12);
    box("#f0ece1", i + 31, j + 13, 2, 32);
  }
  return x.getImageData(0, 0, 128, 128);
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
