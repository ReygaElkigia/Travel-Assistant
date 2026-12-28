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

/** Bagian rute yang sudah dilewati. */
export function passed(t: Track, along: number): [number, number][] {
  const end = pointAt(t, along).at;
  return [...t.pts.filter((_, i) => t.cum[i] < along), end].map((p) => [p.lon, p.lat]);
}

export function circle(at: Point, radius: number, n = 28) {
  const ring = Array.from({ length: n + 1 }, (_, i) => {
    const p = move(at, Math.cos((i / n) * 2 * Math.PI) * radius, Math.sin((i / n) * 2 * Math.PI) * radius);
    return [p.lon, p.lat];
  });
  return { type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [ring] } };
}
