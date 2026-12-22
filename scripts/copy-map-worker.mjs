// MapLibre menjalankan worker dari alamat sendiri, yang tidak ikut dibundel oleh Next.
// Salinannya disajikan dari /public dan selalu sama dengan versi paket yang terpasang.
import { copyFileSync, mkdirSync } from "node:fs";

const to = new URL("../public/maplibre/", import.meta.url);
mkdirSync(to, { recursive: true });
copyFileSync(new URL("../node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url), new URL("maplibre-gl-worker.mjs", to));
