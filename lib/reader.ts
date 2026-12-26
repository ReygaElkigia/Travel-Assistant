import { LANGS } from "./countries";
import { modelFor, MODELS, type ModelName, type RawLine, type ReaderReply } from "./reader-models";

export type Line = RawLine & { unclear: boolean };
type Progress = (label: string) => void;

const HAN = /[\u3040-\u30ff\u3400-\u9fff]/;
const NO_SPACES = /[\u3040-\u30ff\u3400-\u9fff\u0e00-\u0e7f]/;
const ARABIC = /[\u0600-\u06ff]/;

let worker: Worker | undefined;
let seq = 0;

function readWithPaddle(model: ModelName, photo: Blob, onProgress: Progress): Promise<RawLine[]> {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    let timer: ReturnType<typeof setTimeout>;
    const w = (worker ??= new Worker(new URL("./reader.worker.ts", import.meta.url), { type: "module" }));
    const end = (fail?: string, lines?: RawLine[]) => {
      clearTimeout(timer);
      w.removeEventListener("message", onMessage);
      w.removeEventListener("error", onError);
      if (lines) return resolve(lines);
      w.terminate();
      if (worker === w) worker = undefined;
      reject(new Error(fail));
    };
    // Batas waktu dihitung ulang setiap ada kemajuan, jadi unduhan lambat tidak diputus.
    const alive = () => {
      clearTimeout(timer);
      timer = setTimeout(() => end("Pembaca tidak menjawab"), 60_000);
    };
    const onError = () => end("Pembaca berhenti");
    const onMessage = ({ data }: MessageEvent<ReaderReply>) => {
      if (data.id !== id) return;
      alive();
      if (data.type === "unduh") onProgress(`Mengunduh pembaca tulisan, ${Math.min(MODELS[model].mb, Math.round(data.mb))} dari ${MODELS[model].mb} MB (sekali saja)`);
      else if (data.type === "baca") onProgress("Membaca tulisan");
      else if (data.type === "selesai") end(undefined, data.lines);
      else end(data.message);
    };
    w.addEventListener("message", onMessage);
    w.addEventListener("error", onError);
    alive();
    createImageBitmap(photo).then((bitmap) => w.postMessage({ id, model, bitmap }, [bitmap]), () => end("Foto tidak terbaca"));
  });
}

async function readWithTesseract(ocr: string, photo: Blob, onProgress: Progress): Promise<RawLine[]> {
  const { createWorker } = await import("tesseract.js");
  const w = await createWorker(ocr, 1, {
    logger: (m) => {
      if (m.status === "recognizing text") onProgress(`Membaca tulisan ${Math.round(m.progress * 100)}%`);
      else if (m.status.startsWith("loading language")) onProgress("Mengunduh data bahasa (sekali saja)");
    },
  });
  try {
    const { data } = await w.recognize(photo, {}, { blocks: true });
    return (data.blocks ?? [])
      .flatMap((b) => b.paragraphs.flatMap((p) => p.lines))
      .map(({ text, confidence, bbox: b }) => ({ text, confidence: confidence / 100, x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0 }));
  } finally {
    void w.terminate();
  }
}

/** Model Arab menulis huruf dari kiri ke kanan seperti di foto. Angka dan huruf Latin sudah benar. */
const toLogical = (t: string) => (ARABIC.test(t) ? [...t].reverse().join("").replace(/[A-Za-z0-9٠-٩.,:]+/g, (s) => [...s].reverse().join("")) : t);

/** Papan satu huruf seperti 男, 女, 出, dan 押 penting. Satu huruf Latin biasanya hanya bintik. */
const meaningful = (l: RawLine) => {
  const letters = l.text.match(/\p{L}/gu)?.length ?? 0;
  return letters > 1 || (letters === 1 && HAN.test(l.text) && l.confidence >= 0.9);
};

/** Menyambung kalimat yang terpotong ke baris berikutnya, tanpa menggabungkan daftar menu. */
function joinWrapped(lines: Line[]): Line[] {
  const out: Line[] = [];
  for (const l of lines) {
    // 立入 sendirian berarti "masuk". Tanpa 禁止 di baris bawahnya, artinya jadi terbalik.
    const ban = /^(禁止|厳禁|禁止です)[!！]?$/.test(l.text) && !l.unclear && out.find((p) =>
      !p.unclear && HAN.test(p.text) && p.text.length <= 8
      && p.x < l.x + l.w && l.x < p.x + p.w
      && l.y - (p.y + p.h) < l.h && l.y > p.y + p.h / 2);
    const starts = /^[\u3041-\u309f]/.test(l.text) || /^\p{Ll}/u.test(l.text);
    const above = ban || (starts && !l.unclear && out.find((p) =>
      !p.unclear
      && !/[。！？.!?:)）\d]$/.test(p.text)
      && Math.min(p.h, l.h) > Math.max(p.h, l.h) * 0.3
      && Math.abs(p.x - l.x) < l.h * 1.5
      && Math.abs(l.y - (p.y + p.h)) < l.h * 0.7));
    if (!above) { out.push({ ...l }); continue; }
    above.text += (HAN.test(above.text) ? "" : " ") + l.text;
    const right = Math.max(above.x + above.w, l.x + l.w);
    above.x = Math.min(above.x, l.x);
    above.w = right - above.x;
    above.h = l.y + l.h - above.y;
  }
  return out;
}

const MAX_LINES = 24;

/** Membaca tulisan pada foto di perangkat pengguna. */
export async function readLines(photo: Blob, lang: string, height: number, onProgress: Progress): Promise<Line[]> {
  const ocr = LANGS[lang]?.ocr;
  const model = modelFor(lang);
  let raw: RawLine[] | undefined;
  let clear = 0.8;
  let keep = 0.6;
  onProgress("Menyiapkan pembaca tulisan");
  if (model) {
    try {
      raw = await readWithPaddle(model, photo, onProgress);
    } catch (e) {
      console.warn("Pembaca utama gagal, memakai cadangan:", e);
    }
  }
  if (!raw) {
    if (!ocr) throw new Error("Bahasa ini belum bisa dibaca dari foto.");
    clear = 0.6;
    keep = 0.45;
    try {
      raw = await readWithTesseract(ocr, photo, onProgress);
    } catch {
      throw new Error("Pembaca tulisan gagal disiapkan. Periksa koneksi internet, lalu coba lagi.");
    }
  }
  const lines = raw
    .map((l) => ({ ...l, text: (model === "arab" ? toLogical(l.text) : l.text).trim() }))
    .map((l) => ({ ...l, text: NO_SPACES.test(l.text) ? l.text.replace(/(?<=[^\x00-\x7f])\s+(?=[^\x00-\x7f])/g, "") : l.text }))
    .filter(meaningful)
    .map((l) => ({ ...l, unclear: l.confidence < clear }))
    // Bintik yang ragu dibuang. Tulisan sebesar papan tetap ditandai agar tidak terlewat.
    .filter((l) => !l.unclear || (l.confidence >= keep && l.h > height * 0.03));
  const biggest = joinWrapped(lines).sort((a, b) => b.h * b.w - a.h * a.w).slice(0, MAX_LINES);
  return biggest.sort((a, b) => (Math.abs(a.y - b.y) < Math.min(a.h, b.h) / 2 ? a.x - b.x : a.y - b.y));
}
