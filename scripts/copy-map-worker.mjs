// MapLibre menjalankan worker dari alamat sendiri, yang tidak ikut dibundel oleh Next.
// Salinannya disajikan dari /public dan selalu sama dengan versi paket yang terpasang.
import { copyFileSync, mkdirSync } from "node:fs";

const to = new URL("../public/maplibre/", import.meta.url);
mkdirSync(to, { recursive: true });
copyFileSync(new URL("../node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url), new URL("maplibre-gl-worker.mjs", to));

// Pembuka kompresi gedung 3D Jepang, dimuat hanya saat dibutuhkan.
const draco = new URL("../public/draco/", import.meta.url);
mkdirSync(draco, { recursive: true });
copyFileSync(new URL("../node_modules/draco3dgltf/draco_decoder_gltf_nodejs.js", import.meta.url), new URL("decoder.js", draco));
copyFileSync(new URL("../node_modules/draco3dgltf/draco_decoder_gltf.wasm", import.meta.url), new URL("decoder.wasm", draco));
