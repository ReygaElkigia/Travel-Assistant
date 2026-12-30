// Menulis public/plateau.json: alamat gedung 3D berfoto per kota atau distrik di Jepang.
// Katalog aslinya 9 MB, terlalu besar untuk diunduh HP. Jalankan setahun sekali: npm run plateau
import { writeFileSync } from "node:fs";

const { datasets } = await (await fetch("https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets")).json();
const best = {};
for (const d of datasets) {
  if (d.type_en !== "bldg" || d.format !== "3D Tiles" || d.texture === false || Number(d.lod) !== 2) continue;
  const code = d.ward_code ?? d.city_code;
  if (!best[code] || d.year > best[code].year) best[code] = d;
}
const base = "https://assets.cms.plateau.reearth.io/assets/";
const list = Object.fromEntries(Object.entries(best).sort().filter(([, d]) => d.url.startsWith(base)).map(([code, d]) => [code, d.url.slice(base.length).replace("/tileset.json", "")]));
writeFileSync("public/plateau.json", JSON.stringify(list));
console.log(`${Object.keys(list).length} kota`);
