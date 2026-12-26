import { distance } from "./geo";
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
};

export const KINDS: Kind[] = [
  { id: "air", label: "Air minum", one: "Keran air minum", near: 800, far: 3000, find: ["[amenity=drinking_water]", "[amenity~\"^(fountain|water_point)$\"][drinking_water=yes]"], is: (t) => t.amenity === "drinking_water" || (/^(fountain|water_point)$/.test(t.amenity) && t.drinking_water === "yes") },
  { id: "toilet", label: "Toilet", one: "Toilet umum", near: 800, far: 3000, find: ["[amenity=toilets]"], is: (t) => t.amenity === "toilets" },
  { id: "mushola", label: "Mushola", one: "Tempat salat", near: 1500, far: 6000, find: ["[amenity=place_of_worship][religion~\"^(muslim|multifaith)$\"]", "[amenity=prayer_room]"], is: (t) => t.amenity === "prayer_room" || (t.amenity === "place_of_worship" && /^(muslim|multifaith)$/.test(t.religion)) },
  { id: "halal", label: "Halal", one: "Makanan halal", near: 1500, far: 5000, find: ["[\"diet:halal\"~\"^(yes|only)$\"]"], is: (t) => /^(yes|only)$/.test(t["diet:halal"]) },
  { id: "makan", label: "Tempat makan", one: "Tempat makan", near: 300, far: 1500, find: ["[amenity~\"^(restaurant|cafe|fast_food)$\"]"], is: (t) => /^(restaurant|cafe|fast_food)$/.test(t.amenity) },
  { id: "minimarket", label: "Minimarket", one: "Minimarket", near: 600, far: 3000, find: ["[shop~\"^(convenience|supermarket)$\"]"], is: (t) => /^(convenience|supermarket)$/.test(t.shop) },
  { id: "atm", label: "ATM", one: "ATM", near: 600, far: 3000, find: ["[amenity=atm]", "[amenity=bank][atm=yes]"], is: (t) => t.amenity === "atm" || (t.amenity === "bank" && t.atm === "yes") },
  { id: "transport", label: "Stasiun, halte", one: "Halte", near: 500, far: 3000, find: ["[railway~\"^(station|subway_entrance|tram_stop)$\"]", "[highway=bus_stop]"], is: (t) => /^(station|subway_entrance|tram_stop)$/.test(t.railway) || t.highway === "bus_stop" },
  { id: "duduk", label: "Tempat duduk", one: "Bangku", near: 300, far: 1200, find: ["[amenity=bench]"], is: (t) => t.amenity === "bench" },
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
  let name = [t["name:id"], t["name:en"], own, t["brand:en"], t["name:ja-Latn"], t.int_name].find((n) => n && LATIN.test(n));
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

/** Server Overpass milik komunitas OpenStreetMap. Yang kedua dipakai kalau yang pertama penuh. */
const SERVERS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter"];

const wait = (ms: number, signal: AbortSignal) => new Promise<void>((done, stop) => {
  const t = setTimeout(done, ms);
  signal.addEventListener("abort", () => { clearTimeout(t); stop(signal.reason); }, { once: true });
});

async function overpass(query: string, signal: AbortSignal): Promise<Element[]> {
  // Server utama membatasi permintaan beruntun, jadi dicoba sekali lagi setelah jeda.
  for (const url of [...SERVERS, "", SERVERS[0]]) {
    if (!url) {
      await wait(4000, signal);
      continue;
    }
    // AbortSignal.any belum ada di iPhone lama; di sana hanya tanpa batas waktu.
    const limit = AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(14_000)]) : signal;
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
  throw new Error("Daftar tempat sekitar belum bisa dimuat. Periksa koneksi, lalu coba lagi.");
}

/** Disimpan selama halaman terbuka, supaya mengganti pilihan tidak meminta data yang sama. */
const cache = new Map<string, Spot[]>();
const keyOf = (id: AroundId, p: Point) => `${id}|${p.lat.toFixed(3)}|${p.lon.toFixed(3)}`;

async function fetchKinds(kinds: Kind[], p: Point, reach: "near" | "far", signal: AbortSignal) {
  const parts = kinds.map((k) => `(${k.find.map((f) => `nwr(around:${k[reach]},${p.lat.toFixed(5)},${p.lon.toFixed(5)})${f};`).join("")});out center tags qt 300;`);
  const found = await overpass(`[out:json][timeout:12];${parts.join("")}`, signal);
  return kinds.map((k) => {
    const seen = new Set<string>();
    return found
      .filter((e) => e.tags && k.is(e.tags))
      .map((e) => toSpot(e, k))
      .filter((s): s is Spot => s !== null && !seen.has(s.id) && Boolean(seen.add(s.id)))
      .sort((a, b) => distance(p, a) - distance(p, b));
  });
}

/** Memanggil show setiap ada hasil baru, jadi yang dekat tampil lebih dulu daripada pencarian yang diperluas. */
export async function around(ids: AroundId[], p: Point, signal: AbortSignal, show: (spots: Spot[]) => void) {
  const missing = () => ids.filter((id) => !cache.has(keyOf(id, p))).map(kindOf);
  const have = () => ids.flatMap((id) => cache.get(keyOf(id, p)) ?? []);
  if (!missing().length) return show(have());
  // Beberapa pilihan yang diketuk beruntun dijadikan satu permintaan.
  await wait(600, signal);
  for (const reach of ["near", "far"] as const) {
    const kinds = missing();
    if (!kinds.length) break;
    const lists = await fetchKinds(kinds, p, reach, signal);
    kinds.forEach((k, i) => {
      if (lists[i].length || reach === "far") cache.set(keyOf(k.id, p), lists[i]);
    });
    signal.throwIfAborted();
    show(have());
  }
}
