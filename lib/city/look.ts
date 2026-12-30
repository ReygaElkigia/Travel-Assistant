import { GLASS, HOME, OFFICE, PLAIN, SHOP, type RGB } from "./mesh";

export const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;

const NAMED: Record<string, string> = {
  white: "#f1efe9", black: "#3a3a3c", gray: "#9a9a98", grey: "#9a9a98", lightgray: "#cfcfcb", lightgrey: "#cfcfcb", darkgray: "#7a7a79", darkgrey: "#7a7a79", silver: "#c3c6c8",
  red: "#b5523f", darkred: "#8a3a2e", maroon: "#7e3a30", brown: "#8a6448", saddlebrown: "#87583a", sienna: "#a0623f", tan: "#d2b48c", beige: "#e8dfc6", cream: "#efe6cd", ivory: "#f1ecdc",
  yellow: "#e6cd74", gold: "#d1a83d", orange: "#d58a4a", pink: "#e2b6b0", salmon: "#dc9b86", green: "#6f9673", darkgreen: "#4c6e54", lightgreen: "#a9c8a4", olive: "#8c8a56",
  blue: "#6388ab", lightblue: "#a9c5d6", darkblue: "#3f5877", navy: "#3b4a66", teal: "#4f8583", turquoise: "#79b6b0", purple: "#8a718f", wheat: "#e4d3ac", sandybrown: "#d8a874", khaki: "#cfc391", slategray: "#77858f",
};
const MATERIAL: Record<string, string> = {
  brick: "#a8674f", stone: "#cbbfa6", sandstone: "#d8c39a", limestone: "#ded2b8", marble: "#ebe7dd", granite: "#a9a5a0", concrete: "#c4c0b7", cement_block: "#b9b5ac", plaster: "#e6dfcf",
  glass: "#8fa9b6", mirror: "#9db4c0", metal: "#a4adb2", steel: "#a4adb2", copper: "#7fa596", wood: "#a1805d", timber_framing: "#d9cdb2", roof_tiles: "#b0654a", tar_paper: "#6d6c69", slate: "#68717a",
  eternit: "#a7a8a3", gravel: "#b3aea3", grass: "#8fae72", asphalt: "#77797a", clay: "#c08a66", bamboo: "#c3ad74", thatch: "#b59b6a", tin: "#b3b9ba", zinc: "#8d989f",
};

export function colorOf(color?: string, material?: string): RGB | null {
  const c = color?.toLowerCase().trim();
  if (c && /^#[0-9a-f]{6}$/.test(c)) return soft(rgb(c));
  if (c && /^#[0-9a-f]{3}$/.test(c)) return soft(rgb(`#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`));
  const hex = (c && NAMED[c.replace(/[\s_-]/g, "")]) || (material && MATERIAL[material]);
  return hex ? rgb(hex) : null;
}

/** Warna yang terlalu menyala di data tampak seperti mainan. Warna bangunan sungguhan lebih kusam. */
const soft = (c: RGB): RGB => {
  const g = (c[0] + c[1] + c[2]) / 3;
  return c.map((x) => Math.round(Math.min(238, Math.max(34, g + (x - g) * 0.8)))) as RGB;
};

type Town = { walls: string[]; roofs: string[]; tiles?: string; floors: number };
const TOWN: Record<string, Town> = {
  TR: { walls: ["#e7dcc6", "#dfcaa8", "#d8b698", "#ece4d6", "#cdc1ab", "#d9ad93", "#d5cdbd"], roofs: ["#b8b0a3", "#a9a298", "#b06a4c", "#a86248"], tiles: "#b0654a", floors: 4 },
  FR: { walls: ["#e6dcc6", "#ddd0b5", "#ece5d5", "#d8cbb3"], roofs: ["#7d868d", "#8a9298", "#757c82"], tiles: "#a5674f", floors: 5 },
  JP: { walls: ["#d9d8d3", "#c9c6bf", "#e4e2dc", "#b9b4aa", "#cfc2ae", "#a9a49c", "#c7b7a2"], roofs: ["#a9aba9", "#8f9293", "#b7b6b0"], tiles: "#5f666c", floors: 3 },
  KR: { walls: ["#d8d2c6", "#b98d74", "#c9c4ba", "#e2ded5", "#a97a62"], roofs: ["#7fa08a", "#a8a9a4", "#94a59a"], tiles: "#5e6468", floors: 3 },
  CN: { walls: ["#d6d0c4", "#c4bdb0", "#e0dacd", "#b9a48f"], roofs: ["#9c9d99", "#868a8c", "#aba69b"], tiles: "#6d7175", floors: 4 },
  TW: { walls: ["#cfc9bd", "#bfb6a8", "#ddd8cd", "#b8a797"], roofs: ["#a3a6a2", "#7f9d88", "#a5665a"], floors: 4 },
  VN: { walls: ["#e6d9b8", "#dcc79a", "#e8e2d3", "#c9d3c6", "#d8c3ae"], roofs: ["#a8644c", "#a7a59d", "#93a3a0"], tiles: "#a8644c", floors: 3 },
  TH: { walls: ["#e2dccd", "#d3cabb", "#ece7dc", "#d9c7a8"], roofs: ["#a8a69f", "#a86a50", "#8f9698"], tiles: "#b06c44", floors: 3 },
  SG: { walls: ["#e5e1d8", "#d6d2c8", "#eeebe3", "#cdbfa9"], roofs: ["#a9a9a4", "#b0664c", "#93989a"], tiles: "#b0664c", floors: 4 },
  MY: { walls: ["#e3ddd0", "#d5ccbc", "#ece6da", "#cfb99c"], roofs: ["#a9a7a0", "#a9664b", "#8f9596"], tiles: "#a9664b", floors: 3 },
  SA: { walls: ["#ddccab", "#d3bf9b", "#e6dabf", "#cbb592"], roofs: ["#cbbfa6", "#bdb199"], floors: 3 },
};
export const town = (cc: string): Town => TOWN[cc] ?? { walls: ["#ddd8cc", "#cfc8ba", "#e5e0d5", "#c4b8a6"], roofs: ["#a9a79f", "#94979a"], floors: 3 };

const LOW = /^(garage|garages|shed|kiosk|toilets|service|hut|carport|roof|guardhouse|bungalow|stable|greenhouse|storage_tank)$/;
const HOLY = /mosque|church|cathedral|temple|shrine|chapel|monastery|synagogue|pagoda/;
const WORK = /office|commercial|government|public|university|college|hospital|civic/;
const TRADE = /retail|supermarket|hotel|mall|store/;

export const holy = (c = "") => HOLY.test(c);

/** Gaya dindingnya: jendela rumah, kantor, toko, kaca penuh, atau polos. */
export function styleOf(p: { class?: string; subtype?: string; facade_material?: string }, height: number, size: number, seed: number): number {
  const c = p.class ?? p.subtype ?? "";
  if (p.facade_material === "glass" || p.facade_material === "mirror") return GLASS;
  if (LOW.test(c) || HOLY.test(c) || height < 2.4 || size < 9) return PLAIN;
  if (height > 90) return seed % 3 ? GLASS : OFFICE;
  if (WORK.test(c)) return OFFICE;
  if (TRADE.test(c)) return SHOP;
  if (height > 45) return seed % 2 ? OFFICE : HOME;
  return size > 60 && seed % 3 === 0 ? SHOP : HOME;
}

/** Perkiraan jumlah lantai untuk gedung yang tingginya tidak tercatat. */
export function guess(c = "", size: number, seed: number, usual: number) {
  if (LOW.test(c) || size < 25) return 1;
  if (HOLY.test(c)) return 3;
  if (/house|detached|terrace|farm|cabin/.test(c)) return 2;
  return Math.max(1, Math.round(usual + ((seed % 5) - 2) * 0.5 - (size < 70 ? 1 : 0)));
}
