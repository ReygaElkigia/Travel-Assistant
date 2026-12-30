import { VectorTile, type VectorTileFeature } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { PMTiles } from "pmtiles";
import { colorOf, guess, holy, rgb, styleOf, town } from "./look";
import { area, box, Mesh, middle, PLAIN, ROOF, solid, tree, type RGB, type Ring } from "./mesh";
import type { City, CityJob } from "./types";

/** Data gedung terbuka dari Overture Maps: denah, tinggi, bentuk atap, dan warna, digabung dari OpenStreetMap dan sumber lain. */
const BUCKET = "https://overturemaps-extras-us-west-2.s3.amazonaws.com/";
const M = 40_075_016.686;
type XY = [number, number];
type Props = Record<string, string | number | boolean | undefined>;
type Shape = { id: string; rings: Ring[]; p: Props; size: number; at: XY };

let release: Promise<string> | undefined;
/** Hanya dua terbitan terakhir yang disimpan di servernya, jadi yang terbaru dicari dulu. */
const newest = () => (release ??= fetch(`${BUCKET}?list-type=2&prefix=tiles/&delimiter=/`).then(async (r) => {
  const found = [...(await r.text()).matchAll(/<Prefix>(tiles\/\d[^<]+)<\/Prefix>/g)].map((m) => m[1]).sort();
  if (!found.length) throw new Error("Tidak ada terbitan");
  return BUCKET + found.at(-1);
}).catch((e) => {
  release = undefined;
  throw e;
}));
const files = new Map<string, PMTiles>();

const merc = (lat: number, lon: number): XY => [(lon + 180) / 360, (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2];
const seedOf = (s: string) => {
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % 256;
};
const num = (v: unknown) => (typeof v === "number" && isFinite(v) && v > 0 ? v : undefined);
const text = (v: unknown) => (typeof v === "string" ? v : undefined);

/** Membaca semua petak yang menyentuh lingkaran di sekitar titik pusat. */
async function tiles(job: CityJob, z: number, read: (z: number, x: number, y: number) => Promise<ArrayBuffer | undefined>, each: (t: VectorTile, place: (f: VectorTileFeature) => Ring[]) => void) {
  const [ox, oy] = merc(job.lat, job.lon);
  const m = 1 / (M * Math.cos((job.lat * Math.PI) / 180));
  const n = 2 ** z;
  const range = (o: number) => [Math.floor((o - job.radius * m) * n), Math.floor((o + job.radius * m) * n)];
  const [[x0, x1], [y0, y1]] = [range(ox), range(oy)];
  const all: Promise<void>[] = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    all.push(read(z, x, y).then((data) => {
      if (!data) return;
      each(new VectorTile(new PbfReader(new Uint8Array(data))), (f) => f.loadGeometry().map((r) => r.map((p): XY => [((x + p.x / f.extent) / n - ox) / m, (oy - (y + p.y / f.extent) / n) / m])));
    }));
  }
  await Promise.all(all);
}

/** Jaringan HP sering putus sebentar, jadi setiap unduhan dicoba dua kali. */
const twice = <T>(job: () => Promise<T>) => job().catch(() => new Promise<void>((go) => setTimeout(go, 900)).then(job));

const overture = async (name: string) => {
  const url = `${await twice(newest)}${name}.pmtiles`;
  return (z: number, x: number, y: number) => twice(async () => {
    const file = files.get(url) ?? new PMTiles(url);
    files.set(url, file);
    try {
      return (await file.getZxy(z, x, y))?.data;
    } catch (e) {
      // Daftar isi yang gagal dibaca ikut tersimpan di dalamnya, jadi mulai dari baru.
      files.delete(url);
      throw e;
    }
  });
};

/** Titik yang berhimpitan dibuang, dan setiap ring luar dipisahkan bersama lubangnya. */
function polygons(raw: Ring[]): Ring[][] {
  const out: Ring[][] = [];
  for (const r of raw) {
    const ring = r.filter((p, i) => {
      const q = r[(i + 1) % r.length];
      return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.25;
    });
    if (ring.length < 3) continue;
    // Di petak vektor ring luar searah jarum jam. Setelah sumbu y dibalik, luasnya negatif.
    if (area(ring) < 0) out.push([ring]);
    else out.at(-1)?.push(ring);
  }
  return out;
}

async function build(job: CityJob): Promise<City> {
  const near = ([x, y]: XY, r = job.radius) => x * x + y * y < r * r;
  const whole = new Map<string, Shape>();
  const parts = new Map<string, Shape[]>();

  const buildings = overture("buildings").then((read) => tiles(job, 14, read, (t, place) => {
    for (const layer of ["building", "building_part"]) {
      const l = t.layers[layer];
      for (let i = 0; l && i < l.length; i++) {
        const f = l.feature(i);
        if (f.type !== 3) continue;
        polygons(place(f)).forEach((rings, k) => {
          const at = middle(rings[0]);
          if (!near(at)) return;
          const p = f.properties as Props;
          if (p.is_underground === true) return;
          const s: Shape = { id: `${p.id}${k || ""}`, rings, p, size: Math.abs(area(rings[0])), at };
          // Gedung di batas petak muncul di dua petak, salah satunya terpotong.
          if (layer === "building") {
            if ((whole.get(s.id)?.size ?? 0) < s.size) whole.set(s.id, s);
          } else {
            const list = parts.get(String(p.building_id)) ?? [];
            const same = list.findIndex((x) => x.id === s.id);
            if (same < 0) list.push(s);
            else if (list[same].size < s.size) list[same] = s;
            parts.set(String(p.building_id), list);
          }
        });
      }
    }
  }));

  const roads: { a: XY; b: XY; w: number }[] = [];
  const things: { at: XY; what: string }[] = [];
  const rows: Ring[] = [];
  const extras = job.light ? Promise.resolve() : Promise.all([
    tiles(job, 14, (z, x, y) => twice(async () => {
      const r = await fetch(job.roads.replace("{z}", `${z}`).replace("{x}", `${x}`).replace("{y}", `${y}`));
      return r.ok ? r.arrayBuffer() : undefined;
    }), (t, place) => {
      const l = t.layers.transportation;
      for (let i = 0; l && i < l.length; i++) {
        const f = l.feature(i);
        const w = ROAD[String(f.properties.class)];
        if (f.type !== 2 || !w) continue;
        for (const r of place(f)) for (let j = 1; j < r.length; j++) if (near(r[j])) roads.push({ a: r[j - 1], b: r[j], w });
      }
    }),
    overture("base").then((read) => tiles(job, 13, read, (t, place) => {
      for (const layer of ["infrastructure", "land"]) {
        const l = t.layers[layer];
        for (let i = 0; l && i < l.length; i++) {
          const f = l.feature(i);
          const what = String(f.properties.class);
          if (!THINGS.has(what)) continue;
          if (what === "tree_row" && f.type === 2) rows.push(...place(f));
          else if (f.type === 1) for (const r of place(f)) for (const at of r) if (near(at)) things.push({ at, what });
        }
      }
    })),
  ]).catch(() => {});
  await Promise.all([buildings, extras]);

  const mesh = new Mesh();
  const look = town(job.cc);
  const known = [...whole.values()].flatMap((s) => num(s.p.num_floors) ?? (num(s.p.height) ? num(s.p.height)! / 3.3 : [])).sort((a, b) => a - b);
  const usual = known.length > 25 ? (known[known.length >> 1] + look.floors) / 2 : look.floors;
  const starts: number[] = [];
  const spots: number[] = [];
  let measured = 0;

  const raise = (s: Shape, of?: Shape) => {
    const { p } = s;
    const seed = seedOf(s.id);
    const c = text(p.class) ?? text(p.subtype) ?? text(of?.p.class) ?? text(of?.p.subtype) ?? "";
    const own = num(p.height) ?? (num(p.num_floors) && num(p.num_floors)! * 3.2);
    const parent = of && (num(of.p.height) ?? (num(of.p.num_floors) && num(of.p.num_floors)! * 3.2));
    let top = own ?? parent ?? guess(c, s.size, seed, usual) * 3.2;
    let base = num(p.min_height) ?? (num(p.min_floor) && num(p.min_floor)! * 3.2) ?? 0;
    // Atap tanpa dinding, misalnya peneduh halte.
    if (c === "roof" || c === "carport") base = Math.max(base, Math.min(top, 4) - 0.35), top = Math.max(top > 4.5 && own ? top : 4, base + 0.35);
    if (base >= top) base = 0;
    const facade = colorOf(text(p.facade_color) ?? text(of?.p.facade_color), text(p.facade_material) ?? text(of?.p.facade_material));
    const cap = colorOf(text(p.roof_color), text(p.roof_material));
    const shape = text(p.roof_shape) ?? (/^(house|detached|semidetached_house|terrace|bungalow|farm)$/.test(c) ? "gabled" : "flat");
    const wall = facade ?? (holy(c) ? rgb("#d9d0bd") : rgb(look.walls[seed % look.walls.length]));
    const pitched = shape !== "flat" && shape !== "unknown";
    const round = /dome|onion/.test(shape);
    solid(mesh, {
      rings: s.rings, base, top, roof: shape, roofHeight: num(p.roof_height), facing: typeof p.roof_direction === "number" ? p.roof_direction : undefined, across: p.roof_orientation === "across",
      wall, cap: cap ?? (round ? facade ?? rgb("#8b979d") : pitched && look.tiles ? rgb(look.tiles) : facade && of ? facade.map((x) => x * 0.93) as RGB : rgb(look.roofs[(seed >> 3) % look.roofs.length])),
      // Bagian gedung yang mungil, seperti menara dan kubah, tidak berjendela.
      kind: of && (s.size < 40 || holy(c)) ? PLAIN : styleOf({ class: c, facade_material: text(p.facade_material) ?? text(of?.p.facade_material) }, top - base, s.size, seed), seed,
    });
    return own !== undefined;
  };
  for (const s of whole.values()) {
    starts.push(mesh.count);
    spots.push(...s.at);
    const inside = s.p.has_parts ? parts.get(String(s.p.id)) : undefined;
    // Kalau bagian-bagiannya tercatat, garis luarnya hanya pembungkus.
    if (inside?.length) {
      inside.forEach((x) => raise(x, s));
      measured++;
    } else if (raise(s)) measured++;
  }
  starts.push(mesh.count);

  // Benda di jalan. Zebra cross dan pohon dari foto udara tidak digambar dua kali.
  const list = things.sort((a, b) => Math.hypot(...a.at) - Math.hypot(...b.at)).slice(0, 900);
  for (const { at, what } of list) {
    const seed = Math.abs(Math.round(at[0] * 13 + at[1] * 7)) % 256;
    if (what === "tree") tree(mesh, at, seed);
    else if (what === "crossing") {
      if (!job.photo) zebra(mesh, at, roads);
    } else thing(mesh, at, what, roads);
  }
  let planted = 0;
  for (const row of rows) for (let i = 1; i < row.length; i++) {
    const [a, b] = [row[i - 1], row[i]];
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 8));
    for (let k = 0; k < n; k++) {
      const at: XY = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
      if (near(at) && planted++ < 500) tree(mesh, at, (k * 53 + i * 17) % 256);
    }
  }
  return { mesh: mesh.take(), count: mesh.count, starts: new Uint32Array(starts), spots: new Float32Array(spots), total: whole.size, measured };
}

/** Lebar jalan mobil dalam meter. */
const ROAD: Record<string, number> = { motorway: 14, trunk: 12, primary: 11, secondary: 9, tertiary: 7.5, minor: 5.5, service: 3.5 };
const THINGS = new Set(["tree", "tree_row", "crossing", "street_lamp", "traffic_signals", "bench", "bollard", "bus_stop", "fire_hydrant", "waste_basket", "post_box"]);

function closest(at: XY, roads: { a: XY; b: XY; w: number }[]) {
  let best: { d: number; p: XY; turn: number; w: number } | null = null;
  for (const { a, b, w } of roads) {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((at[0] - a[0]) * dx + (at[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    const p: XY = [a[0] + dx * t, a[1] + dy * t];
    const d = Math.hypot(p[0] - at[0], p[1] - at[1]);
    if (!best || d < best.d) best = { d, p, turn: Math.atan2(dy, dx), w };
  }
  return best;
}

function zebra(mesh: Mesh, at: XY, roads: { a: XY; b: XY; w: number }[]) {
  const r = closest(at, roads);
  if (!r || r.d > 5) return;
  const [c, s] = [Math.cos(r.turn), Math.sin(r.turn)];
  const white: RGB = [236, 236, 230];
  for (let q = -r.w / 2 + 0.45; q < r.w / 2 - 0.2; q += 1) {
    const v = [[-1.6, 0], [1.6, 0], [1.6, 0.5], [-1.6, 0.5]].map(([i, j]) => [r.p[0] + i * c - (q + j) * s, r.p[1] + i * s + (q + j) * c]);
    for (const k of [0, 1, 2, 0, 2, 3]) mesh.add(v[k][0], v[k][1], 0.04, [0, 0, 1], ROOF, 1, 0, white, 0);
  }
}

function thing(mesh: Mesh, at: XY, what: string, roads: { a: XY; b: XY; w: number }[]) {
  const dark: RGB = [62, 68, 72];
  const r = what === "bollard" || what === "fire_hydrant" ? null : closest(at, roads);
  let turn = r?.turn ?? 0;
  let [x, y] = at;
  // Lampu lalu lintas dan halte dicatat di tengah jalan. Tiangnya dipindahkan ke tepi.
  if (r && r.d < r.w / 2 + 0.3) {
    x = r.p[0] - Math.sin(turn) * (r.w / 2 + 0.8);
    y = r.p[1] + Math.cos(turn) * (r.w / 2 + 0.8);
  }
  const put = (w: number, d: number, from: number, to: number, color: RGB, dx = 0, dy = 0) =>
    box(mesh, [x + dx * Math.cos(turn) - dy * Math.sin(turn), y + dx * Math.sin(turn) + dy * Math.cos(turn)], w, d, from, to, turn, color);
  switch (what) {
    case "street_lamp": put(0.14, 0.14, 0, 5.6, dark); put(0.24, 1.2, 5.6, 5.75, [214, 214, 206], 0, -0.5); break;
    case "traffic_signals": put(0.14, 0.14, 0, 3.4, dark); put(0.34, 0.3, 2.5, 3.5, [30, 33, 36]); put(0.36, 0.18, 3.2, 3.38, [204, 60, 48]); put(0.36, 0.18, 2.62, 2.8, [70, 170, 110]); break;
    case "bench": put(1.6, 0.45, 0.35, 0.45, [140, 100, 66]); put(1.6, 0.08, 0.45, 0.85, [140, 100, 66], 0, 0.2); put(1.3, 0.3, 0, 0.35, dark); break;
    case "bollard": put(0.18, 0.18, 0, 0.9, dark); break;
    case "bus_stop": put(0.1, 0.1, 0, 2.6, dark); put(0.6, 0.08, 2, 2.6, [11, 87, 208]); break;
    case "fire_hydrant": put(0.28, 0.28, 0, 0.75, [190, 58, 46]); break;
    case "waste_basket": put(0.4, 0.4, 0, 0.9, [74, 92, 80]); break;
    case "post_box": put(0.45, 0.4, 0, 1.3, [196, 62, 46]); break;
    default: turn = 0;
  }
}

const scope = self as unknown as { onmessage: (e: MessageEvent<CityJob>) => void; postMessage: (m: unknown, t?: Transferable[]) => void };
scope.onmessage = async ({ data }) => {
  try {
    const city = await build(data);
    scope.postMessage({ id: data.id, city }, [city.mesh, city.starts.buffer, city.spots.buffer]);
  } catch (e) {
    scope.postMessage({ id: data.id, error: String(e) });
  }
};
