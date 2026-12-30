import type { ExpressionSpecification, FilterSpecification, Map as MlMap, VectorTileSource } from "maplibre-gl";
import { distance } from "../geo";
import { isPhone } from "../light";
import type { Point } from "../types";
import type { CityLayer } from "./layer";
import { aerial, roofPhoto } from "./photo";
import type { City, CityJob, Model, ModelJob } from "./types";

const saving = () => Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
let addresses: Promise<Record<string, string>> | undefined;

/**
 * Memuat gedung asli di sekitar pengguna, lalu menggantinya saat pengguna berpindah.
 * Penyusunannya berjalan di worker, jadi peta tetap lancar selama memuat.
 */
export class CityScene {
  private worker: Worker | null = null;
  private models: Worker | null = null;
  private at: Point | null = null;
  private busy = false;
  private job = 0;
  private modelAt: Point | null = null;
  private failedAt = -Infinity;
  private phone = isPhone();
  private gone = false;
  /** Foto dinding asli besar unduhannya, jadi di HP baru dimuat kalau diminta. */
  private photos = !isPhone();

  constructor(private map: MlMap, private layer: CityLayer, private cc: string, private told: (s: { loading: boolean; offer: boolean }) => void) {}

  private get radius() {
    return this.phone ? 340 : 520;
  }

  /** Dipanggil berkala dengan titik yang sedang dilihat. */
  look(at: Point) {
    if (this.gone) return;
    if (!this.busy && (!this.at || distance(this.at, at) > this.radius * 0.38) && performance.now() - this.failedAt > 15_000) void this.load(at);
    if (this.cc === "JP" && !saving() && (!this.modelAt || distance(this.modelAt, at) > 60)) void this.loadModels(at);
  }

  allowPhotos() {
    this.photos = true;
    this.modelAt = null;
    this.told({ loading: true, offer: false });
  }

  private async load(at: Point) {
    this.busy = true;
    this.worker ??= new Worker(new URL("./city.worker.ts", import.meta.url), { type: "module" });
    const worker = this.worker;
    const air = saving() ? undefined : aerial(this.cc);
    const roads = this.map.getSource<VectorTileSource>("openmaptiles")?.tiles?.[0] ?? "";
    const job: CityJob = { id: ++this.job, ...at, radius: this.radius, cc: this.cc, roads, photo: Boolean(air), light: saving() || !roads };
    const roof = air ? roofPhoto(air, at, this.radius, this.phone).catch(() => null) : null;
    try {
      const city = await new Promise<City>((done, fail) => {
        worker.onmessage = ({ data }) => (data.error ? fail(new Error(data.error)) : done(data.city));
        worker.onerror = () => fail(new Error("Worker gagal"));
        worker.postMessage(job);
      });
      if (this.gone) return;
      if (city.total) {
        this.layer.setPhoto(null);
        this.layer.setCity(at, city, Boolean(air));
        this.map.setFilter("gedung-3d", far(at, this.radius));
      }
      this.at = at;
      // Foto atapnya menyusul, supaya gedungnya tidak menunggu.
      const photo = await roof;
      if (photo && !this.gone && city.total) this.layer.setPhoto(photo);
    } catch {
      // Gedung dari peta dasar tetap tampil. Dicoba lagi nanti.
      this.failedAt = performance.now();
    } finally {
      this.busy = false;
    }
  }

  private async loadModels(at: Point) {
    this.modelAt = at;
    try {
      const code = await ward(at);
      addresses ??= fetch("/plateau.json").then((r) => r.json());
      const path = code && (await addresses)[code];
      if (this.gone) return;
      if (!path) return this.told({ loading: false, offer: false });
      if (!this.photos) return this.told({ loading: false, offer: true });
      this.told({ loading: true, offer: false });
      this.layer.trim(at, 700);
      this.models ??= new Worker(new URL("./model.worker.ts", import.meta.url), { type: "module" });
      this.models.onmessage = ({ data }: MessageEvent<{ id: number; model?: Model; done?: boolean }>) => {
        if (this.gone) return;
        if (data.model) this.layer.addModel(origins.get(data.id)!, data.model);
        if (data.done) this.told({ loading: false, offer: false });
      };
      const job: ModelJob = {
        id: ++this.job, ...at, radius: this.phone ? 70 : 170, url: `https://assets.cms.plateau.reearth.io/assets/${path}/tileset.json`, skip: this.layer.modelUrls,
        budget: this.phone ? 9e6 : 28e6, size: this.phone ? 2048 : 4096,
      };
      const origins = this.origins.set(job.id, at);
      this.models.postMessage(job);
    } catch {
      addresses = undefined;
      this.told({ loading: false, offer: false });
    }
  }
  private origins = new Map<number, Point>();

  close() {
    this.gone = true;
    this.worker?.terminate();
    this.models?.terminate();
  }
}

/** Gedung dari peta dasar hanya untuk yang jauh. Yang dekat sudah digambar sesuai aslinya. */
const far = (at: Point, radius: number): FilterSpecification =>
  ["all", ["!", ["has", "hide_3d"]], [">", ["distance", { type: "Point", coordinates: [at.lon, at.lat] }], radius * 0.97]] as unknown as ExpressionSpecification as FilterSpecification;

/** Kode kota atau distrik di Jepang, dari layanan resmi GSI. */
async function ward(at: Point): Promise<string | null> {
  const r = await fetch(`https://mreversegeocoder.gsi.go.jp/reverse-geocoder/LonLatToAddress?lat=${at.lat.toFixed(4)}&lon=${at.lon.toFixed(4)}`);
  const code = r.ok ? (await r.json()).results?.muniCd : null;
  return code ? String(code).padStart(5, "0") : null;
}
