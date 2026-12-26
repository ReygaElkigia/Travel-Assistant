import { distance, nearby } from "./geo";
import type { Place, Point } from "./types";

export type AroundId = "air" | "toilet" | "mushola" | "halal" | "makan" | "minimarket" | "atm" | "transport" | "duduk" | "apotek" | "klinik" | "polisi";
type Tags = Record<string, string>;

export type Spot = Place & { cat: AroundId; facts: string[] };

type Kind = {
  id: AroundId;
  label: string;
  /** Sebutan untuk tempat yang tidak bernama di peta. */
  one: string;
  /** Radius pencarian pertama, lalu radius bila tidak ada hasil, dalam meter. */
  near: number;
  far: number;
  /** Penyaring Overpass. */
  find: string[];
  is: (t: Tags) => boolean;
  /** Data peta tidak memuat jenis ini, jadi hanya bisa dari Overpass. */
  extra?: boolean;
};

export const KINDS: Kind[] = [
  { id: "air", label: "Air minum", one: "Keran air minum", near: 800, far: 3000, find: ["[amenity=drinking_water]", "[amenity~\"^(fountain|water_point)$\"][drinking_water=yes]"], is: (t) => t.amenity === "drinking_water" || (/^(fountain|water_point)$/.test(t.amenity) && t.drinking_water === "yes") },
  { id: "toilet", label: "Toilet", one: "Toilet umum", near: 800, far: 3000, find: ["[amenity=toilets]"], is: (t) => t.amenity === "toilets" },
  { id: "mushola", label: "Mushola", one: "Tempat salat", near: 1500, far: 6000, find: ["[amenity=place_of_worship][religion~\"^(muslim|multifaith)$\"]", "[amenity=prayer_room]"], is: (t) => t.amenity === "prayer_room" || (t.amenity === "place_of_worship" && /^(muslim|multifaith)$/.test(t.religion)) },
  { id: "halal", label: "Halal", one: "Makanan halal", near: 1500, far: 5000, find: ["[\"diet:halal\"~\"^(yes|only)$\"]"], is: (t) => /^(yes|only)$/.test(t["diet:halal"]), extra: true },
  { id: "makan", label: "Tempat makan", one: "Tempat makan", near: 300, far: 1500, find: ["[amenity~\"^(restaurant|cafe|fast_food)$\"]"], is: (t) => /^(restaurant|cafe|fast_food)$/.test(t.amenity) },
  { id: "minimarket", label: "Minimarket", one: "Minimarket", near: 600, far: 3000, find: ["[shop~\"^(convenience|supermarket)$\"]"], is: (t) => /^(convenience|supermarket)$/.test(t.shop) },
  { id: "atm", label: "ATM", one: "ATM", near: 600, far: 3000, find: ["[amenity=atm]", "[amenity=bank][atm=yes]"], is: (t) => t.amenity === "atm" || (t.amenity === "bank" && t.atm === "yes") },
  { id: "transport", label: "Stasiun, halte", one: "Halte", near: 500, far: 3000, find: ["[railway~\"^(station|subway_entrance|tram_stop)$\"]", "[highway=bus_stop]"], is: (t) => /^(station|subway_entrance|tram_stop)$/.test(t.railway) || t.highway === "bus_stop" },
  { id: "duduk", label: "Tempat duduk", one: "Bangku", near: 300, far: 1200, find: ["[amenity=bench]"], is: (t) => t.amenity === "bench", extra: true },
  { id: "apotek", label: "Apotek", one: "Apotek", near: 800, far: 4000, find: ["[amenity=pharmacy]"], is: (t) => t.amenity === "pharmacy" },
  { id: "klinik", label: "Klinik, RS", one: "Klinik", near: 1500, far: 6000, find: ["[amenity~\"^(clinic|hospital)$\"]"], is: (t) => /^(clinic|hospital)$/.test(t.amenity) },
  { id: "polisi", label: "Polisi", one: "Pos polisi", near: 1200, far: 5000, find: ["[amenity=police]"], is: (t) => t.amenity === "police" },
];

export const kindOf = (id: AroundId) => KINDS.find((k) => k.id === id)!;

const LATIN = /^[\p{Script=Latin}\P{L}]+$/u;
const DAYS: Record<string, string> = { Mo: "Sen", Tu: "Sel", We: "Rab", Th: "Kam", Fr: "Jum", Sa: "Sab", Su: "Min", PH: "hari libur", off: "tutup" };

function factsOf(t: Tags, cat: AroundId): string[] {
  const f: string[] = [];
  if (t.access === "customers") f.push("Khusus pelanggan");
  if (t.fee === "no") f.push("Gratis");
  if (t.fee === "yes") f.push(t.charge ? `Berbayar, ${t.charge}` : "Berbayar");
  if (cat === "air" && t.bottle === "yes") f.push("Bisa isi botol");
  if (cat === "toilet") {
    const p = t["toilets:position"] ?? "";
    if (/seated/.test(p)) f.push("Kloset duduk");
    if (/squat/.test(p)) f.push("Kloset jongkok");
    if (t.changing_table === "yes") f.push("Meja ganti popok");
  }
  if (cat === "mushola" && t.religion === "multifaith") f.push("Ruang doa semua agama");
  if (cat === "halal") f.push(t["diet:halal"] === "only" ? "Semua menu halal" : "Ada menu halal");
  if (t.wheelchair === "yes" || t["toilets:wheelchair"] === "yes") f.push("Bisa kursi roda");
  if (t.level && /^-?\d+$/.test(t.level) && t.level !== "0") f.push(Number(t.level) < 0 ? `Bawah tanah lantai ${-Number(t.level)}` : `Lantai ${Number(t.level) + 1}`);
  const h = t.opening_hours;
  if (h === "24/7") f.push("Buka 24 jam");
  else if (h && h.length < 60) f.push(`Buka ${h.replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH|off)\b/g, (d) => DAYS[d])}`);
  return f;
}

type Element = { type: string; id: number; lat?: number; lon?: number; center?: Point; tags: Tags };

function toSpot(e: Element, k: Kind): Spot | null {
  const t = e.tags;
  const at = e.center ?? (e.lat !== undefined ? { lat: e.lat, lon: e.lon! } : null);
  if (!at || /^(private|no)$/.test(t.access) || t.drinking_water === "no" && k.id === "air") return null;
  const own = t.name ?? t.brand ?? (k.id === "atm" ? t.operator : undefined);
  let name = [t["name:id"], t["name:en"], own, t["brand:en"], t["name:ja-Latn"], t["name:latin"], t.int_name].find((n) => n && LATIN.test(n));
  if (t.railway === "subway_entrance") name = t.ref ? `Pintu stasiun ${t.ref}` : (name ?? "Pintu stasiun");
  if (t.railway === "station" && !name) name = "Stasiun";
  return {
    id: `${e.type[0].toUpperCase()}${e.id}`,
    name: name ?? k.one,
    local: own && own !== name ? own : undefined,
    area: "",
    cc: "",
    ...at,
    cat: k.id,
    facts: factsOf(t, k.id),
  };
}

const TILE_ZOOM = 14;
const TILES = 2 ** TILE_ZOOM;
/** Radius pencarian di data peta: pertama, lalu saat Overpass tidak menjawab. */
const TILE_NEAR = 900;
const TILE_FAR = 2500;

const tileX = (lon: number) => ((lon + 180) / 360) * TILES;
const tileY = (lat: number) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * TILES;

let tileUrl: Promise<string> | undefined;
const tiles = new Map<string, Promise<Element[]>>();

async function readTile(x: number, y: number): Promise<Element[]> {
  tileUrl ??= fetch("https://tiles.openfreemap.org/planet").then(async (r) => (await r.json()).tiles[0]);
  const url = (await tileUrl).replace("{z}", String(TILE_ZOOM)).replace("{x}", String(x)).replace("{y}", String(y));
  const [{ VectorTile }, { PbfReader }, res] = await Promise.all([import("@mapbox/vector-tile"), import("pbf"), fetch(url, { signal: AbortSignal.timeout(20_000) })]);
  // Ubin tanpa isi, misalnya di laut, dijawab 204 atau 404.
  if (res.status === 204 || res.status === 404) return [];
  if (!res.ok) throw new Error(String(res.status));
  const poi = new VectorTile(new PbfReader(new Uint8Array(await res.arrayBuffer()))).layers.poi;
  return Array.from({ length: poi?.length ?? 0 }, (_, i) => {
    const f = poi.feature(i);
    const p = f.properties as Tags;
    const g = f.toGeoJSON(x, y, TILE_ZOOM).geometry;
    const [lon, lat] = g.type === "Point" ? g.coordinates : [NaN, NaN];
    const sub = p.subclass;
    const tags: Tags = { ...p };
    if (p.class === "place_of_worship") Object.assign(tags, { amenity: "place_of_worship", religion: sub });
    else if (p.class === "railway") tags.railway = sub === "tram_stop" ? sub : "station";
    else if (sub === "bus_stop") tags.highway = sub;
    else if (sub === "convenience" || sub === "supermarket") tags.shop = sub;
    else tags.amenity = sub;
    // Nomor di data peta: nomor OpenStreetMap dikali 10, lalu 1 titik, 2 garis, 3 relasi.
    const id = f.id ?? 0;
    return { type: ["", "node", "way", "relation"][id % 10] || "poi", id: Math.floor(id / 10), lat, lon, tags };
  });
}

/** Tempat dari data peta yang sama dengan peta 3D-nya: cepat dan selalu ada, tetapi tanpa rincian. */
async function fromTiles(kinds: Kind[], p: Point, radius: number) {
  const dy = radius / 111_195;
  const dx = dy / Math.cos((p.lat * Math.PI) / 180);
  const jobs: Promise<Element[]>[] = [];
  for (let x = Math.floor(tileX(p.lon - dx)); x <= Math.floor(tileX(p.lon + dx)); x++) {
    for (let y = Math.floor(tileY(p.lat + dy)); y <= Math.floor(tileY(p.lat - dy)); y++) {
      const key = `${x}/${y}`;
      let job = tiles.get(key);
      if (!job) {
        job = readTile(x, y);
        tiles.set(key, job);
        job.catch(() => { tiles.delete(key); tileUrl = undefined; });
      }
      jobs.push(job);
    }
  }
  const all = (await Promise.all(jobs)).flat();
  return kinds.map((k) => pickOut(all, k, p).filter((s) => distance(p, s) <= radius));
}

function pickOut(found: Element[], k: Kind, p: Point): Spot[] {
  const seen = new Set<string>();
  return found
    .filter((e) => e.tags && k.is(e.tags))
    .map((e) => toSpot(e, k))
    .filter((s): s is Spot => s !== null && !seen.has(s.id) && Boolean(seen.add(s.id)))
    .sort((a, b) => distance(p, a) - distance(p, b));
}

/** Server Overpass milik komunitas OpenStreetMap: rinciannya lengkap, tetapi sering penuh. */
const SERVERS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter"];
/** Setelah semua server gagal, tidak dihubungi lagi sampai waktu ini, kecuali pengguna memintanya. */
let restUntil = 0;
export const askAgain = () => { restUntil = 0; };

const wait = (ms: number, signal: AbortSignal) => new Promise<void>((done, stop) => {
  const t = setTimeout(done, ms);
  signal.addEventListener("abort", () => { clearTimeout(t); stop(signal.reason); }, { once: true });
});

async function overpass(query: string, signal: AbortSignal): Promise<Element[]> {
  for (const url of Date.now() < restUntil ? [] : SERVERS) {
    // AbortSignal.any belum ada di iPhone lama; di sana hanya tanpa batas waktu.
    const limit = AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(12_000)]) : signal;
    try {
      const res = await fetch(url, { method: "POST", body: new URLSearchParams({ data: query }), signal: limit });
      if (!res.ok) continue;
      const data: { elements: Element[]; remark?: string } = await res.json();
      // Server penuh kadang menjawab 200 dengan daftar kosong dan catatan galat.
      if (data.remark && !data.elements.length) continue;
      return data.elements;
    } catch {
      signal.throwIfAborted();
      // Coba server berikutnya.
    }
  }
  if (Date.now() >= restUntil) restUntil = Date.now() + 45_000;
  throw new Error("Overpass tidak menjawab");
}

async function fromOverpass(kinds: Kind[], p: Point, reach: "near" | "far", signal: AbortSignal) {
  const parts = kinds.map((k) => `(${k.find.map((f) => `nwr(around:${k[reach]},${p.lat.toFixed(5)},${p.lon.toFixed(5)})${f};`).join("")});out center tags qt 300;`);
  const found = await overpass(`[out:json][timeout:10];${parts.join("")}`, signal);
  return kinds.map((k) => pickOut(found, k, p));
}

/** reach: sejauh mana sudah dicari, dalam meter. 0 berarti sumbernya tidak menjawab. */
export type Found = { list: Spot[]; reach: number };
export type Around = Partial<Record<AroundId, Found>>;

/** Hasil lengkap disimpan selama halaman terbuka, supaya mengganti pilihan tidak meminta data yang sama. */
const cache = new Map<string, Found>();
const keyOf = (id: AroundId, p: Point) => `${id}|${p.lat.toFixed(3)}|${p.lon.toFixed(3)}`;

/**
 * Tempat dari data peta tampil lebih dulu, lalu diganti hasil Overpass yang lebih rinci.
 * show dipanggil setiap ada hasil baru. Gagal hanya kalau data petanya pun tidak bisa dimuat.
 */
export async function around(ids: AroundId[], p: Point, signal: AbortSignal, show: (a: Around) => void) {
  const now: Around = {};
  for (const id of ids) {
    const saved = cache.get(keyOf(id, p));
    if (saved) now[id] = saved;
  }
  const todo = ids.filter((id) => !now[id]).map(kindOf);
  if (Object.keys(now).length || !todo.length) show({ ...now });
  if (!todo.length) return;

  const basic = todo.filter((k) => !k.extra);
  let mapDown = false;
  if (basic.length) {
    try {
      const lists = await fromTiles(basic, p, TILE_NEAR);
      signal.throwIfAborted();
      basic.forEach((k, i) => { if (lists[i].length) now[k.id] = { list: lists[i], reach: TILE_NEAR }; });
      show({ ...now });
    } catch {
      signal.throwIfAborted();
      mapDown = true;
    }
  }

  // Beberapa pilihan yang diketuk beruntun dijadikan satu permintaan.
  await wait(700, signal);
  const done = new Set<AroundId>();
  try {
    for (const reach of ["near", "far"] as const) {
      const kinds = todo.filter((k) => !done.has(k.id));
      if (!kinds.length) break;
      const lists = await fromOverpass(kinds, p, reach, signal);
      kinds.forEach((k, i) => {
        if (!lists[i].length && reach === "near") return;
        done.add(k.id);
        now[k.id] = { list: lists[i], reach: k[reach] };
        cache.set(keyOf(k.id, p), now[k.id]!);
      });
      signal.throwIfAborted();
      show({ ...now });
    }
  } catch {
    signal.throwIfAborted();
    const empty = todo.filter((k) => !now[k.id]);
    const wider = empty.filter((k) => !k.extra);
    if (wider.length && !mapDown) {
      const lists = await fromTiles(wider, p, TILE_FAR).catch(() => null);
      signal.throwIfAborted();
      wider.forEach((k, i) => { now[k.id] = lists ? { list: lists[i], reach: TILE_FAR } : { list: [], reach: 0 }; });
    }
    empty.forEach((k) => { now[k.id] ??= { list: [], reach: 0 }; });
    show({ ...now });
    // Masjid sering lebih jauh dari itu, dan makanan halal tidak ada di data peta. Keduanya dicari lewat namanya.
    await Promise.all(([["mushola", "masjid"], ["halal", "halal"]] as const).map(async ([id, search]) => {
      if (!now[id] || now[id].list.length) return;
      const list = await nearby(search, p).catch(() => []);
      signal.throwIfAborted();
      if (!list.length) return;
      now[id] = { list: list.map((m) => ({ ...m, local: m.local === m.name ? undefined : m.local, cat: id, facts: [] })), reach: kindOf(id).far };
      show({ ...now });
    }));
    if (mapDown) throw new Error("Daftar tempat sekitar belum bisa dimuat. Periksa koneksi, lalu coba lagi.");
  }
}
