import { distance } from "./geo";
import type { Point } from "./types";
import { bearing, move, turnBy } from "./walk";

/** Satu foto jalan dari relawan. heading: arah tengah fotonya. round: foto 360 derajat. */
export type Shot = Point & { id: string; heading: number; round: boolean; taken: string; src: string; from: "Panoramax" | "KartaView"; /** Rangkaian foto, untuk mencari pemotretnya. */ set?: string; page: string };
export type Credit = { by: string; license: string; tiles?: { url: string; cols: number; rows: number; size: number; width: number; height: number } };

const PANORAMAX = "https://api.panoramax.xyz/api";
/** Pada tingkat ini setiap foto masih tercatat satu per satu. */
const ZOOM = 15;
const TILES = 2 ** ZOOM;
/** Foto sejauh ini masih menggambarkan tempat pengguna berdiri, dalam meter. */
const REACH = 24;
const REACH_FLAT = 16;

const cells = new Map<string, Promise<Shot[]>>();

/** Setiap petak cukup diambil sekali. Petak yang gagal boleh dicoba lagi setengah menit kemudian. */
function cell(key: string, load: () => Promise<Shot[]>) {
  let job = cells.get(key);
  if (!job) {
    job = load().catch(() => {
      setTimeout(() => cells.delete(key), 30_000);
      return [];
    });
    cells.set(key, job);
  }
  return job;
}

async function panoramax(x: number, y: number): Promise<Shot[]> {
  const [{ VectorTile }, { PbfReader }, res] = await Promise.all([
    import("@mapbox/vector-tile"), import("pbf"), fetch(`${PANORAMAX}/map/${ZOOM}/${x}/${y}.mvt`, { signal: AbortSignal.timeout(15_000) }),
  ]);
  if (res.status === 204 || res.status === 404) return [];
  if (!res.ok) throw new Error(String(res.status));
  const layer = new VectorTile(new PbfReader(new Uint8Array(await res.arrayBuffer()))).layers.pictures;
  const all = Array.from({ length: layer?.length ?? 0 }, (_, i) => {
    const f = layer.feature(i);
    const p = f.properties;
    const g = f.toGeoJSON(x, y, ZOOM).geometry;
    const [lon, lat] = g.type === "Point" ? g.coordinates : [NaN, NaN];
    const id = String(p.id);
    return {
      id, lat, lon, heading: Number(p.heading ?? NaN), round: p.type === "equirectangular", taken: String(p.ts ?? ""), from: "Panoramax" as const,
      src: `${PANORAMAX}/pictures/${id}/sd.jpg`, set: p.first_sequence ? String(p.first_sequence) : undefined, page: `https://api.panoramax.xyz/#focus=pic&pic=${id}`,
    };
  }).filter((s) => Number.isFinite(s.heading) && Number.isFinite(s.lat));
  return alongStreets(all);
}

/**
 * Membuang foto yang tidak membantu mencari jalan. Banyak foto biasa memotret papan atau semak, jadi yang dipakai
 * hanya yang kameranya menghadap arah gerak pemotretnya. Pada foto 360, kompasnya kadang meleset sampai 100 derajat.
 * Kameranya terpasang tetap, jadi foto yang selisih arahnya berbeda dari rangkaiannya pasti salah catat.
 */
export function alongStreets(all: Shot[]) {
  const sets = new Map<string, Shot[]>();
  for (const s of all) if (s.set) sets.set(s.set, [...(sets.get(s.set) ?? []), s]);
  const good: Shot[] = [];
  for (const list of sets.values()) {
    list.sort((a, b) => a.taken.localeCompare(b.taken));
    const near = (a?: Shot, b?: Shot) => { const d = a && b ? distance(a, b) : 0; return d > 1.5 && d < 60; };
    const seen = list.flatMap((s, i) => {
      const [last, next] = [list[i - 1], list[i + 1]];
      const way = near(s, next) ? bearing(s, next) : near(last, s) ? bearing(last, s) : null;
      return way === null ? [] : [{ s, off: turnBy(way, s.heading) }];
    });
    const sum = (f: (r: number) => number) => seen.reduce((t, x) => t + f((x.off * Math.PI) / 180), 0);
    const [c, d] = [sum(Math.cos), sum(Math.sin)];
    const steady = seen.length > 3 && Math.hypot(c, d) / seen.length > 0.7;
    const mean = (Math.atan2(d, c) * 180) / Math.PI;
    for (const { s, off } of seen) if (s.round ? steady && Math.abs(turnBy(mean, off)) < 25 : Math.abs(off) < 35) good.push(s);
  }
  return good;
}

type KartaPhoto = { id: string; lat: string; lng: string; heading: string; projection: string; shotDate: string | null; imageLthUrl: string; sequenceId: string; sequenceIndex: string };

async function kartaview(lat: number, lon: number): Promise<Shot[]> {
  const res = await fetch(`https://api.kartaview.org/2.0/photo/?lat=${lat}&lng=${lon}&radius=250&itemsPerPage=100`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(String(res.status));
  const list: KartaPhoto[] = (await res.json()).result?.data ?? [];
  // Arah 0 di sini berarti arahnya tidak tercatat. Foto 360-nya terlalu besar untuk HP.
  return list.filter((k) => k.projection === "PLANE" && Number(k.heading) && k.imageLthUrl).map((k) => ({
    id: `k${k.id}`, lat: Number(k.lat), lon: Number(k.lng), heading: Number(k.heading), round: false, taken: (k.shotDate ?? "").slice(0, 10), from: "KartaView" as const,
    src: k.imageLthUrl, page: `https://kartaview.org/details/${k.sequenceId}/${k.sequenceIndex}/track-info`,
  }));
}

/** Foto di sekitar satu titik. Hasilnya bertahap: sumber yang lambat tidak menahan yang cepat. */
export function shotsNear(p: Point, add: (shots: Shot[]) => void) {
  const x = (lon: number) => Math.floor(((lon + 180) / 360) * TILES);
  const y = (lat: number) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * TILES);
  const a = move(p, -80, 80);
  const b = move(p, 80, -80);
  for (let i = x(a.lon); i <= x(b.lon); i++) for (let j = y(a.lat); j <= y(b.lat); j++) void cell(`${i}/${j}`, () => panoramax(i, j)).then(add);
  // Dibulatkan ke petak sekitar 200 meter. Koordinat persis pengguna tidak ikut terkirim.
  const lat = Math.round(p.lat * 500) / 500;
  const lon = Math.round(p.lon * 500) / 500;
  void cell(`k${lat}/${lon}`, () => kartaview(lat, lon)).then(add);
}

/** Foto yang paling cocok untuk orang yang berdiri di titik ini dan melihat ke arah ini. */
export function bestShot(shots: Iterable<Shot>, at: Point, view: number, keep?: string): Shot | null {
  let best: Shot | null = null;
  let low = Infinity;
  const year = new Date().getFullYear();
  for (const s of shots) {
    if (Math.abs(s.lat - at.lat) > 0.0004) continue;
    const d = distance(at, s);
    const off = Math.abs(turnBy(s.heading, view));
    if (d > (s.round ? REACH : REACH_FLAT) || (!s.round && off > 38)) continue;
    const age = Math.min(10, year - (Number(s.taken.slice(0, 4)) || year - 10));
    // Foto 360 menang karena pengguna bisa menoleh. Foto yang sedang tampil dipertahankan supaya tidak berkedip.
    const cost = d + (s.round ? -10 : off * 0.3) + age * 0.8 - (s.id === keep ? 4 : 0);
    if (cost < low) [best, low] = [s, cost];
  }
  return best;
}

export async function creditOf(s: Shot, signal: AbortSignal): Promise<Credit> {
  if (!s.set) return { by: "", license: "CC BY-SA" };
  const res = await fetch(`${PANORAMAX}/collections/${s.set}/items/${s.id}`, { signal });
  if (!res.ok) throw new Error(String(res.status));
  const i = await res.json();
  const name = String(i.properties?.["geovisio:producer"] ?? "");
  const m = Object.values((i.properties?.["tiles:tile_matrix_sets"] ?? {}) as Record<string, { tileMatrix?: { tileWidth: number; matrixWidth: number; matrixHeight: number }[] }>)[0]?.tileMatrix?.[0];
  const [width, height] = i.properties?.["pers:interior_orientation"]?.sensor_array_dimensions ?? [];
  const url = i.asset_templates?.tiles?.href;
  return {
    by: name.includes("@") ? "" : name,
    license: String(i.properties?.license ?? "").replace(/^etalab-2\.0$/i, "Licence Ouverte 2.0").replace(/^CC-BY-SA-/i, "CC BY-SA "),
    tiles: s.round && m && url && width ? { url, cols: m.matrixWidth, rows: m.matrixHeight, size: m.tileWidth, width, height } : undefined,
  };
}
