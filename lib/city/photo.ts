import type { Point } from "../types";
import type { Photo } from "./layer";

type Source = { url: string; zoom: number; credit: string };
const wmts = (base: string, layer: string, style: string, set: string) =>
  `${base}?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=${style}&FORMAT=image/jpeg&TILEMATRIXSET=${set}&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}`;

/** Foto udara resmi yang dibuka pemerintahnya, tajam sampai ke mobil dan marka jalan. Negara lain memakai peta gambar. */
const AERIAL: Record<string, Source> = {
  JP: { url: "https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg", zoom: 18, credit: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noreferrer">Foto: GSI Jepang</a>' },
  FR: { url: wmts("https://data.geopf.fr/wmts", "ORTHOIMAGERY.ORTHOPHOTOS", "normal", "PM"), zoom: 19, credit: "Foto: IGN Prancis" },
  TW: { url: "https://wmts.nlsc.gov.tw/wmts/PHOTO2/default/GoogleMapsCompatible/{z}/{y}/{x}", zoom: 19, credit: "Foto: NLSC Taiwan" },
};
export const aerial = (cc: string): Source | undefined => AERIAL[cc];

/** Foto udara di sekitar satu titik, untuk ditempelkan ke atap gedung. */
export async function roofPhoto(s: Source, at: Point, radius: number, phone: boolean): Promise<Photo | null> {
  const z = 18;
  const n = 2 ** z;
  const lat = (at.lat * Math.PI) / 180;
  const [x, y] = [((at.lon + 180) / 360) * n, ((1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2) * n];
  const perTile = (40_075_016.686 * Math.cos(lat)) / n;
  const count = Math.min(phone ? 8 : 12, Math.ceil((radius * 2) / perTile) + 1);
  const [x0, y0] = [Math.round(x - count / 2), Math.round(y - count / 2)];
  const side = count * 256;
  const tiles = await Promise.all(Array.from({ length: count * count }, async (_, i) => {
    const [tx, ty] = [i % count, Math.floor(i / count)];
    try {
      const r = await fetch(s.url.replace("{z}", `${z}`).replace("{x}", `${x0 + tx}`).replace("{y}", `${y0 + ty}`));
      if (!r.ok) return null;
      return { image: await createImageBitmap(await r.blob(), { resizeWidth: 256, resizeHeight: 256 }), x: tx * 256, y: ty * 256 };
    } catch {
      return null;
    }
  }));
  const good = tiles.filter((t) => t !== null);
  if (good.length < tiles.length * 0.8) return null;
  return { tiles: good, side, scale: 1 / (perTile * count), dx: (x - x0) / count, dy: (y - y0) / count };
}
