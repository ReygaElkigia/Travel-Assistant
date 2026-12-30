import type { StyleSpecification } from "maplibre-gl";

const STYLE = "https://tiles.openfreemap.org/styles/positron";
/** Tidak pernah terlihat pada jarak pandang pejalan kaki, tetapi tetap membebani HP di setiap gambar. */
const FAR = /^(label_|boundary|airport|landcover_ice|landcover_glacier|water_name|waterway_line_label|highway-name-path|aeroway|tunnel_|highway_)|casing$|subtle$/;

let base: Promise<StyleSpecification> | undefined;

/**
 * Gaya peta yang sudah dirampingkan. Gambar perisai nomor jalan dan huruf miring tidak dipakai,
 * jadi berkasnya (sekitar 220 KB) tidak ikut diunduh. close: hanya untuk peta jarak dekat.
 */
export async function mapStyle(close: boolean): Promise<StyleSpecification> {
  base ??= fetch(STYLE).then((r) => {
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  });
  let full: StyleSpecification;
  try {
    full = structuredClone(await base);
  } catch (e) {
    base = undefined;
    throw e;
  }
  const layers = full.layers.filter((l) => !/shield/.test(l.id) && !(close && FAR.test(l.id)));
  for (const l of layers) {
    if (l.type !== "symbol") continue;
    delete l.layout?.["icon-image"];
    const font = l.layout?.["text-font"];
    if (Array.isArray(font)) l.layout!["text-font"] = ["Noto Sans Regular"];
  }
  const used = new Set(layers.map((l) => ("source" in l ? l.source : "")));
  const sources = Object.fromEntries(Object.entries(full.sources).filter(([id]) => used.has(id)));
  return { version: 8, name: full.name, glyphs: full.glyphs, sources, layers };
}
