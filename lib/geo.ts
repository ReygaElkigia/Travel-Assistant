import { getCountry } from "./countries";
import type { Place, Point } from "./types";

type PhotonProps = Record<string, string | number | undefined>;
type PhotonFeature = { properties: PhotonProps; geometry: { coordinates: [number, number] } };

const PHOTON = "https://photon.komoot.io";

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { signal });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new Error("Peta tidak bisa dihubungi. Periksa koneksi, lalu coba lagi.");
  }
  if (!res.ok) throw new Error("Layanan peta sedang sibuk. Coba lagi sebentar.");
  return res.json();
}

const uniq = (xs: unknown[]) => [...new Set(xs.filter(Boolean).map(String))];

function toPlace(f: PhotonFeature, local?: PhotonFeature): Place {
  const p = f.properties;
  const l = local?.properties;
  const [lon, lat] = f.geometry.coordinates;
  const street = [p.street, p.housenumber].filter(Boolean).join(" ");
  const name = String(p.name ?? (street || p.locality || p.district || p.city || p.state || p.country || "Tanpa nama"));
  const localParts = l && uniq([l.state, l.city, l.district, l.locality, [l.street, l.housenumber].filter(Boolean).join(" ")]);
  return {
    id: `${p.osm_type}${p.osm_id}`,
    name,
    local: l?.name ? String(l.name) : undefined,
    localAddress: localParts?.join(", ") || undefined,
    area: uniq([street, p.locality, p.district, p.city, p.state, p.country]).filter((x) => x !== name).slice(-3).join(", "),
    cc: String(p.countrycode ?? "").toUpperCase(),
    lat,
    lon,
  };
}

/** Photon adalah server demo tanpa jaminan. Kalau gagal, lewati dulu beberapa menit supaya pengguna tidak menunggu lagi. */
let photonDownUntil = 0;

class PhotonDown extends Error {}

async function photonJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const ac = new AbortController();
  const stop = () => ac.abort();
  if (signal?.aborted) stop();
  signal?.addEventListener("abort", stop);
  const t = setTimeout(stop, 5000);
  try {
    return await getJson<T>(url, ac.signal);
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new PhotonDown();
  } finally {
    clearTimeout(t);
    signal?.removeEventListener("abort", stop);
  }
}

/** Nama Latin untuk pengguna dan nama aksara setempat dalam satu hasil. */
async function photon(path: string, params: URLSearchParams, signal?: AbortSignal): Promise<Place[]> {
  const en = new URLSearchParams(params);
  en.set("lang", "en");
  // Tanpa "default", Photon mengikuti bahasa browser dan aksara setempat hilang.
  const own = new URLSearchParams(params);
  own.set("lang", "default");
  type R = { features: PhotonFeature[] };
  if (Date.now() < photonDownUntil) throw new PhotonDown();
  let a: R, b: R;
  try {
    [a, b] = await Promise.all([
      photonJson<R>(`${PHOTON}${path}?${en}`, signal),
      photonJson<R>(`${PHOTON}${path}?${own}`, signal).catch(() => ({ features: [] }) as R),
    ]);
  } catch (e) {
    if (e instanceof PhotonDown) photonDownUntil = Date.now() + 5 * 60_000;
    throw e;
  }
  const locals = new Map(b.features.map((f) => [`${f.properties.osm_type}${f.properties.osm_id}`, f]));
  const seen = new Set<string>();
  return a.features
    .map((f) => toPlace(f, locals.get(`${f.properties.osm_type}${f.properties.osm_id}`)))
    .filter((p) => !seen.has(p.id) && seen.add(p.id));
}

/*
 * Cadangan: Nominatim milik OpenStreetMap. Aturannya (operations.osmfoundation.org/policies/nominatim):
 * paling banyak 1 permintaan per detik, hasil disimpan, dan tidak boleh dipakai untuk saran sambil mengetik.
 * Jadi panggil hanya setelah pengguna menekan tombol.
 */
const NOMINATIM = "https://nominatim.openstreetmap.org";
type NominatimHit = {
  osm_type: string;
  osm_id: number;
  lat: string;
  lon: string;
  name?: string;
  address?: Record<string, string>;
  namedetails?: Record<string, string> | null;
};
const nominatimCache = new Map<string, NominatimHit[]>();
let nominatimQueue: Promise<unknown> = Promise.resolve();

async function nominatim(path: "/search" | "/reverse", params: Record<string, string>): Promise<Place[]> {
  const url = `${NOMINATIM}${path}?${new URLSearchParams({ ...params, format: "jsonv2", addressdetails: "1", namedetails: "1", "accept-language": "en" })}`;
  let hits = nominatimCache.get(url);
  if (!hits) {
    const job = nominatimQueue.then(() => getJson<NominatimHit[] | NominatimHit | { error: string }>(url));
    nominatimQueue = job.catch(() => {}).then(() => new Promise((r) => setTimeout(r, 1100)));
    const r = await job;
    hits = Array.isArray(r) ? r : "osm_id" in r ? [r] : [];
    nominatimCache.set(url, hits);
  }
  return hits.map((h) => {
    const a = h.address ?? {};
    const local = h.namedetails?.name;
    return {
      ...toPlace({
        geometry: { coordinates: [Number(h.lon), Number(h.lat)] },
        properties: {
          osm_type: h.osm_type[0].toUpperCase(), osm_id: h.osm_id, name: h.name || undefined, street: a.road, housenumber: a.house_number,
          locality: a.neighbourhood, district: a.suburb ?? a.quarter, city: a.city ?? a.town ?? a.village, state: a.state ?? a.province,
          country: a.country, countrycode: a.country_code,
        },
      }),
      local,
    };
  });
}

const boxAround = (p: Point, km: number) => {
  const dLat = km / 111;
  const dLon = dLat / Math.max(0.1, Math.cos((p.lat * Math.PI) / 180));
  return [p.lon - dLon, p.lat + dLat, p.lon + dLon, p.lat - dLat].map((n) => n.toFixed(4)).join(",");
};

async function orElse<T>(first: Promise<T>, backup: () => Promise<T>): Promise<T> {
  try {
    return await first;
  } catch (e) {
    if (e instanceof PhotonDown) return backup();
    throw e;
  }
}

/** Ejaan Indonesia yang berbeda dari nama di peta. */
const CITY_ALIAS: Record<string, string> = {
  madinah: "Medina Saudi Arabia", mekah: "Mecca", mekkah: "Mecca", makkah: "Mecca", jedah: "Jeddah", kairo: "Cairo",
  roma: "Rome", wina: "Vienna", praha: "Prague", athena: "Athens", moskow: "Moscow", venesia: "Venice", jenewa: "Geneva",
  lisbon: "Lisbon", kopenhagen: "Copenhagen", singapura: "Singapore", singapur: "Singapore", yerusalem: "Jerusalem",
};

/** null: saran sambil mengetik sedang tidak tersedia, pengguna perlu menekan Cari (submitCity). */
export async function searchCity(q: string, signal?: AbortSignal): Promise<Place[] | null> {
  const params = new URLSearchParams({ q: CITY_ALIAS[q.toLowerCase()] ?? q, limit: "8" });
  for (const l of ["city", "district", "state", "county"]) params.append("layer", l);
  return orElse<Place[] | null>(photon("/api/", params, signal).then(knownFirst), async () => null);
}

export async function submitCity(q: string) {
  return knownFirst(await nominatim("/search", { q: CITY_ALIAS[q.toLowerCase()] ?? q, limit: "8", featureType: "settlement" }));
}

/** Negara yang dikenal aplikasi didahulukan, urutan lain tetap dari layanan peta. */
function knownFirst(found: Place[]) {
  return found.sort((a, b) => Number(!getCountry(a.cc)) - Number(!getCountry(b.cc))).slice(0, 6);
}

export async function searchPlace(q: string, near: Point, signal?: AbortSignal) {
  const params = new URLSearchParams({ q, limit: "12", lat: `${near.lat}`, lon: `${near.lon}`, zoom: "14" });
  const found = await orElse(photon("/api/", params, signal), () => nominatim("/search", { q, limit: "12", viewbox: boxAround(near, 50) }));
  const close = found.filter((p) => distance(near, p) < 300_000);
  return (close.length ? close : found).slice(0, 8);
}

export async function reverse(p: Point): Promise<Place | undefined> {
  const at = { lat: `${p.lat}`, lon: `${p.lon}` };
  const [hit] = await orElse(photon("/reverse", new URLSearchParams({ ...at, limit: "1" })), () => nominatim("/reverse", { ...at, zoom: "10" }));
  return hit;
}

export type CategoryId = "toilet" | "stasiun" | "masjid" | "halal" | "makan" | "minimarket" | "atm" | "apotek" | "rs" | "wisata";

export const CATEGORIES: { id: CategoryId; label: string; tags: string[]; q?: string[] }[] = [
  { id: "toilet", label: "Toilet", tags: ["amenity:toilets"] },
  { id: "stasiun", label: "Stasiun", tags: ["railway:station", "railway:subway_entrance"] },
  { id: "masjid", label: "Masjid", tags: ["amenity:place_of_worship"], q: ["mosque", "masjid"] },
  { id: "halal", label: "Makanan halal", tags: ["amenity:restaurant", "amenity:fast_food"], q: ["halal"] },
  { id: "makan", label: "Tempat makan", tags: ["amenity:restaurant", "amenity:cafe"] },
  { id: "minimarket", label: "Minimarket", tags: ["shop:convenience"] },
  { id: "atm", label: "ATM", tags: ["amenity:atm"] },
  { id: "apotek", label: "Apotek", tags: ["amenity:pharmacy"] },
  { id: "rs", label: "Rumah sakit", tags: ["amenity:hospital"] },
  { id: "wisata", label: "Tempat wisata", tags: ["tourism:attraction", "tourism:museum", "tourism:viewpoint"] },
];

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export async function nearby(id: CategoryId, near: Point): Promise<Place[]> {
  const c = CATEGORIES.find((x) => x.id === id)!;
  const params = new URLSearchParams({ lat: `${near.lat}`, lon: `${near.lon}`, limit: "25" });
  for (const t of c.tags) params.append("osm_tag", t);
  // Pencarian kata tanpa batas area mendahulukan nama yang mirip di negara lain.
  if (c.q) params.set("bbox", [near.lon - 0.08, near.lat - 0.065, near.lon + 0.08, near.lat + 0.065].map((n) => n.toFixed(4)).join());
  else params.set("radius", "3");
  const search = c.q
    ? Promise.all(c.q.map((q) => photon("/api/", new URLSearchParams([...params, ["q", q]])))).then((all) => all.flat())
    : photon("/reverse", params);
  const found = await orElse(search, async () => {
    const q = c.q?.[0] ?? `[${c.tags[0].replace(":", "=")}]`;
    const within = (km: number) => nominatim("/search", { q, limit: "40", bounded: "1", viewbox: boxAround(near, km) });
    // Hasil Nominatim tidak urut jarak, jadi mulai dari kotak kecil supaya yang terdekat tidak terlewat.
    const close = await within(1);
    return close.length >= 3 ? close : within(6);
  });
  return found
    .map((p) => (p.name === "Tanpa nama" || (id === "toilet" && !p.local) ? { ...p, name: id === "toilet" ? "Toilet umum" : c.label } : p))
    // Sebagian toilet umum hanya bernomor.
    .map((p) => (id === "toilet" && /^\d+$/.test(p.name) ? { ...p, name: `Toilet umum ${p.name}`, local: undefined } : p))
    .filter((p) => distance(near, p) < 30_000)
    .sort((a, b) => distance(near, a) - distance(near, b))
    .filter((p, i, all) => all.findIndex((o) => o.id === p.id) === i)
    // Satu stasiun besar sering tercatat berkali-kali, sekali per operator.
    .filter((p, i, all) => id !== "stasiun" || all.findIndex((o) => plain(o.name) === plain(p.name) && distance(o, p) < 500) === i)
    .slice(0, 10);
}

export function distance(a: Point, b: Point): number {
  const r = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(h));
}

export const fmtDist = (m: number) =>
  m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toLocaleString("id-ID", { maximumFractionDigits: m < 9950 ? 1 : 0 })} km`;

/** Untuk hitung mundur saat berjalan: lebih halus di jarak dekat. */
export const fmtNear = (m: number) => (m < 100 ? `${Math.max(5, Math.round(m / 5) * 5)} m` : fmtDist(m));

export function fmtDur(s: number) {
  const min = Math.max(1, Math.round(s / 60));
  return min < 60 ? `${min} menit` : `${Math.floor(min / 60)} jam${min % 60 ? ` ${min % 60} menit` : ""}`;
}

export type Mode = "foot" | "bike" | "car";
export type Step = { text: string; distance: number; at: Point; icon: "lurus" | "kiri" | "kanan" | "balik" | "tiba" };
export type Route = { distance: number; duration: number; line: [number, number][]; steps: Step[] };

type OsrmStep = {
  name: string;
  distance: number;
  maneuver: { type: string; modifier?: string; exit?: number; location: [number, number]; bearing_after: number };
};

const TURN: Record<string, string> = {
  left: "Belok kiri", right: "Belok kanan", "slight left": "Serong kiri", "slight right": "Serong kanan",
  "sharp left": "Belok tajam ke kiri", "sharp right": "Belok tajam ke kanan", straight: "Lurus terus", uturn: "Putar balik",
};
const COMPASS = ["utara", "timur laut", "timur", "tenggara", "selatan", "barat daya", "barat", "barat laut"];

function toStep(s: OsrmStep): Step {
  const { type, modifier = "straight", exit, location, bearing_after } = s.maneuver;
  const name = s.name.replaceAll(";", ", ");
  const into = name ? ` ke ${name}` : "";
  let text: string;
  if (type === "depart") text = `Mulai ke arah ${COMPASS[Math.round(bearing_after / 45) % 8]}${name ? ` di ${name}` : ""}`;
  else if (type === "arrive") text = "Anda sampai di tujuan";
  else if (/round|rotary/.test(type)) text = exit ? `Di bundaran, ambil jalan keluar ke-${exit}${into}` : `Keluar dari bundaran${into}`;
  else if (type === "fork") text = `Di percabangan, ambil ${modifier.includes("left") ? "kiri" : modifier.includes("right") ? "kanan" : "jalur lurus"}${into}`;
  else text = `${TURN[modifier] ?? "Lurus terus"}${into}`;
  const icon =
    type === "arrive" ? "tiba" : type === "depart" ? "lurus" : modifier === "uturn" ? "balik"
    : modifier.includes("left") ? "kiri" : modifier.includes("right") ? "kanan" : "lurus";
  return { text, distance: s.distance, at: { lon: location[0], lat: location[1] }, icon };
}

export async function getRoute(from: Point, to: Point, mode: Mode, signal?: AbortSignal): Promise<Route> {
  const url = `https://routing.openstreetmap.de/routed-${mode}/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}?overview=full&geometries=geojson&steps=true`;
  const data = await getJson<{
    code: string;
    routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] }; legs: { steps: OsrmStep[] }[] }[];
  }>(url, signal);
  const r = data.routes?.[0];
  if (data.code !== "Ok" || !r) throw new Error("Rute darat ke tempat ini tidak ditemukan. Coba moda lain.");
  return {
    distance: r.distance,
    duration: r.duration,
    line: r.geometry.coordinates,
    steps: r.legs.flatMap((l) => l.steps).map(toStep),
  };
}

const WEATHER: [number, string][] = [
  [0, "Cerah"], [2, "Cerah berawan"], [3, "Mendung"], [48, "Berkabut"], [57, "Gerimis"], [67, "Hujan"],
  [77, "Salju"], [82, "Hujan"], [86, "Hujan salju"], [99, "Badai petir"],
];

export type Now = { temp: number; sky: string; rain: number | null; tz: string };

export async function getNow(p: Point): Promise<Now> {
  const d = await getJson<{
    timezone: string;
    current: { temperature_2m: number; weather_code: number };
    daily: { precipitation_probability_max: (number | null)[] };
  }>(
    `https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&current=temperature_2m,weather_code&daily=precipitation_probability_max&timezone=auto&forecast_days=1`,
  );
  return {
    temp: Math.round(d.current.temperature_2m),
    sky: WEATHER.find(([max]) => d.current.weather_code <= max)?.[1] ?? "",
    rain: d.daily.precipitation_probability_max[0],
    tz: d.timezone,
  };
}

export async function getRate(from: string): Promise<number> {
  const d = await getJson<{ rates: Record<string, number> }>(`https://open.er-api.com/v6/latest/${from}`);
  if (!d.rates?.IDR) throw new Error("Kurs mata uang ini belum tersedia.");
  return d.rates.IDR;
}
