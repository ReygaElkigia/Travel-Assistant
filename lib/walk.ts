import type { Route } from "./geo";
import type { Point } from "./types";

const R = Math.PI / 180;
const M = 111_195;

/** Selisih dua titik dalam meter, cukup teliti untuk jarak jalan kaki. */
const delta = (a: Point, b: Point) => ({ x: (b.lon - a.lon) * M * Math.cos(a.lat * R), y: (b.lat - a.lat) * M });

export const move = (p: Point, east: number, north: number): Point => ({ lat: p.lat + north / M, lon: p.lon + east / (M * Math.cos(p.lat * R)) });

export const bearing = (a: Point, b: Point) => {
  const d = delta(a, b);
  return (Math.atan2(d.x, d.y) / R + 360) % 360;
};

/** Selisih sudut terpendek, -180 sampai 180. */
export const turnBy = (from: number, to: number) => ((to - from + 540) % 360) - 180;

export type Track = { pts: Point[]; cum: number[]; total: number; stepAt: number[] };

export function makeTrack(route: Route): Track {
  const pts = route.line.map(([lon, lat]) => ({ lat, lon })).filter((p, i, a) => !i || p.lat !== a[i - 1].lat || p.lon !== a[i - 1].lon);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    const d = delta(pts[i - 1], pts[i]);
    cum.push(cum[i - 1] + Math.hypot(d.x, d.y));
  }
  const total = cum[cum.length - 1];
  const sum = route.steps.reduce((s, x) => s + x.distance, 0) || 1;
  let at = 0;
  const stepAt = route.steps.map((s) => {
    const here = (at / sum) * total;
    at += s.distance;
    return here;
  });
  return { pts, cum, total, stepAt };
}

export function pointAt(t: Track, along: number): { at: Point; bearing: number } {
  if (t.pts.length < 2) return { at: t.pts[0], bearing: 0 };
  const m = Math.max(0, Math.min(t.total, along));
  let i = 1;
  while (i < t.pts.length - 1 && t.cum[i] < m) i++;
  const a = t.pts[i - 1];
  const b = t.pts[i];
  const k = (m - t.cum[i - 1]) / (t.cum[i] - t.cum[i - 1] || 1);
  return { at: { lat: a.lat + (b.lat - a.lat) * k, lon: a.lon + (b.lon - a.lon) * k }, bearing: bearing(a, b) };
}

/** Arah jalan beberapa meter ke depan, supaya peta tidak berputar di setiap lekuk kecil. */
export const headingAt = (t: Track, along: number) => {
  const a = pointAt(t, Math.min(along, t.total - 1));
  const b = pointAt(t, along + 14);
  return a.at.lat === b.at.lat && a.at.lon === b.at.lon ? a.bearing : bearing(a.at, b.at);
};

/**
 * Mencari posisi pengguna di sepanjang rute. Bagian di dekat posisi terakhir didahulukan,
 * karena rute yang berbalik arah bisa lewat di jalan yang sama dua kali.
 */
export function progress(t: Track, p: Point, last: number): { along: number; off: number } {
  const best = (from: number, to: number) => {
    let hit = { along: last, off: Infinity };
    for (let i = 1; i < t.pts.length; i++) {
      if (t.cum[i] < from || t.cum[i - 1] > to) continue;
      const seg = delta(t.pts[i - 1], t.pts[i]);
      const v = delta(t.pts[i - 1], p);
      const len2 = seg.x ** 2 + seg.y ** 2 || 1;
      const k = Math.max(0, Math.min(1, (v.x * seg.x + v.y * seg.y) / len2));
      const off = Math.hypot(v.x - seg.x * k, v.y - seg.y * k);
      if (off < hit.off) hit = { along: t.cum[i - 1] + (t.cum[i] - t.cum[i - 1]) * k, off };
    }
    return hit;
  };
  const near = best(last - 40, last + 150);
  return near.off < 30 ? near : best(0, t.total);
}

type Box3 = { part: "badan" | "gelap" | "ransel"; w: number; d: number; x?: number; y?: number; from: number; to: number };

/** Tokoh pejalan kaki dari balok, seperti piktogram pada rambu. size: tinggi dalam meter. step: -1 sampai 1. */
export function walker(at: Point, heading: number, size: number, step: number) {
  const s = step * 0.13;
  const boxes: Box3[] = [
    { part: "gelap", w: 0.13, d: 0.14, x: -0.09, y: s, from: 0, to: 0.44 },
    { part: "gelap", w: 0.13, d: 0.14, x: 0.09, y: -s, from: 0, to: 0.44 },
    { part: "badan", w: 0.34, d: 0.2, from: 0.44, to: 0.78 },
    { part: "gelap", w: 0.09, d: 0.12, x: -0.22, y: -s, from: 0.44, to: 0.76 },
    { part: "gelap", w: 0.09, d: 0.12, x: 0.22, y: s, from: 0.44, to: 0.76 },
    { part: "ransel", w: 0.26, d: 0.12, y: -0.16, from: 0.48, to: 0.76 },
    { part: "gelap", w: 0.2, d: 0.2, from: 0.81, to: 1.02 },
  ];
  const sin = Math.sin(heading * R);
  const cos = Math.cos(heading * R);
  const put = (x: number, y: number) => {
    const p = move(at, (x * cos + y * sin) * size, (y * cos - x * sin) * size);
    return [p.lon, p.lat];
  };
  return {
    type: "FeatureCollection" as const,
    features: boxes.map(({ part, w, d, x = 0, y = 0, from, to }) => {
      const ring = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([i, j]) => put(x + (i * w) / 2, y + (j * d) / 2));
      return { type: "Feature" as const, properties: { part, from: from * size, to: to * size }, geometry: { type: "Polygon" as const, coordinates: [ring] } };
    }),
  };
}

export function circle(at: Point, radius: number, n = 28) {
  const ring = Array.from({ length: n + 1 }, (_, i) => {
    const p = move(at, Math.cos((i / n) * 2 * Math.PI) * radius, Math.sin((i / n) * 2 * Math.PI) * radius);
    return [p.lon, p.lat];
  });
  return { type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [ring] } };
}
