// Menulis components/icons.tsx: hanya ikon dan gaya yang dipakai situs ini.
// Paket aslinya membawa enam gaya untuk setiap ikon, tiga kali lebih berat untuk diunduh HP.
// Setelah memakai ikon baru, jalankan: npm run icons
import fs from "node:fs";
import path from "node:path";

const OUT = path.join("components", "icons.tsx");
const names = new Set();
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (p !== OUT && p.endsWith(".tsx")) {
      for (const [, list] of fs.readFileSync(p, "utf8").matchAll(/import \{([^}]+)\} from "@\/components\/icons"/g)) {
        list.split(",").map((x) => x.trim()).filter(Boolean).forEach((x) => names.add(x));
      }
    }
  }
};
["app", "components"].forEach(walk);

const path_ = (source, weight) => {
  const at = source.indexOf(`"${weight}"`);
  const part = source.slice(at, source.indexOf("\n  ]", at));
  const found = [...part.matchAll(/d: "([^"]+)"/g)].map((m) => m[1]);
  if (at < 0 || !found.length || /"(circle|rect|line|polyline|polygon)"/.test(part)) throw new Error(`Gaya ${weight} tidak terbaca`);
  return found.join("");
};
const lines = [...names].sort().map((name) => {
  const file = `node_modules/@phosphor-icons/react/dist/defs/${name.replace(/Icon$/, "")}.es.js`;
  const source = fs.readFileSync(file, "utf8");
  return `export const ${name} = icon("${path_(source, "fill")}", "${path_(source, "bold")}");`;
});
fs.writeFileSync(OUT, `// Dibuat oleh scripts/make-icons.mjs dari Phosphor Icons (lisensi MIT). Jangan diubah langsung.
import type { SVGProps } from "react";

type Props = SVGProps<SVGSVGElement> & { weight?: "fill" | "bold" };

const icon = (fill: string, bold: string) =>
  function Icon({ weight = "fill", ...rest }: Props) {
    return <svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" fill="currentColor" viewBox="0 0 256 256" {...rest}><path d={weight === "bold" ? bold : fill} /></svg>;
  };

${lines.join("\n")}
`);
console.log(`${lines.length} ikon ditulis ke ${OUT}`);
