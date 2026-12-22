import { LANGS } from "./countries";
import type { SignBlock, SignResult, Translation } from "./types";

let aiStatus: Promise<boolean> | undefined;
export function hasAi() {
  return (aiStatus ??= fetch("/api/status")
    .then((r) => r.json())
    .then((d) => Boolean(d.ai))
    .catch(() => {
      aiStatus = undefined;
      return false;
    }));
}

export async function post<T>(url: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new Error("Tidak ada koneksi internet. Sambungkan lagi, lalu coba ulang.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Ada gangguan di server. Coba lagi.");
  return data as T;
}

const mmCode = (c: string) => (c === "zh" ? "zh-CN" : c);
const cache = new Map<string, string>();

async function freeTranslate(text: string, from: string, to: string): Promise<string> {
  if (from === to) return text;
  const key = `${from}|${to}|${text}`;
  const hit = cache.get(key);
  if (hit) return hit;
  let data;
  try {
    const q = new URLSearchParams({ q: text.slice(0, 480), langpair: `${mmCode(from)}|${mmCode(to)}` });
    data = await (await fetch(`https://api.mymemory.translated.net/get?${q}`)).json();
  } catch {
    throw new Error("Layanan terjemahan tidak bisa dihubungi. Periksa koneksi, lalu coba lagi.");
  }
  if (data.quotaFinished || Number(data.responseStatus) === 429) {
    throw new Error("Jatah terjemahan gratis hari ini habis. Coba lagi besok.");
  }
  if (Number(data.responseStatus) !== 200) throw new Error("Pasangan bahasa ini belum bisa diterjemahkan.");
  let out = String(data.responseData.translatedText).trim();
  // Memori terjemahan kadang menambah tanda tanya yang tidak ada di sumbernya.
  if (!/[?？؟]/.test(text)) out = out.replace(/\s*[?？]$/, "");
  cache.set(key, out);
  return out;
}

export async function translate(text: string, from: string, to: string): Promise<Translation> {
  if (await hasAi()) return post<Translation>("/api/translate", { text, from, to });
  return { text: await freeTranslate(text, from, to), latin: null, note: null, engine: "gratis" };
}

export type Photo = { url: string; width: number; height: number };

/** Mengecilkan foto ke sisi terpanjang 1568 px supaya koordinat dari model cocok langsung. */
export function toPhoto(src: CanvasImageSource, w: number, h: number): Photo {
  const k = Math.min(1, 1568 / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * k);
  canvas.height = Math.round(h * k);
  canvas.getContext("2d")!.drawImage(src, 0, 0, canvas.width, canvas.height);
  return { url: canvas.toDataURL("image/jpeg", 0.85), width: canvas.width, height: canvas.height };
}

const CJK = /[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef\u0e00-\u0e7f]/;

export async function readSign(
  photo: Photo,
  from: string,
  to: string,
  place: string | undefined,
  onProgress: (label: string) => void,
): Promise<SignResult> {
  if (await hasAi()) {
    onProgress("Membaca dan menerjemahkan");
    const image = photo.url.slice(photo.url.indexOf(",") + 1);
    return post<SignResult>("/api/vision", { image, width: photo.width, height: photo.height, to, place });
  }

  const ocr = LANGS[from]?.ocr;
  if (!ocr) throw new Error("Bahasa ini belum bisa dibaca dari foto.");
  onProgress("Menyiapkan pembaca tulisan");
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker(ocr, 1, {
    logger: (m) => {
      if (m.status === "recognizing text") onProgress(`Membaca tulisan ${Math.round(m.progress * 100)}%`);
      else if (m.status.startsWith("loading language")) onProgress("Mengunduh data bahasa (sekali saja)");
    },
  });
  try {
    const { data } = await worker.recognize(photo.url, {}, { blocks: true });
    const lines = (data.blocks ?? [])
      .flatMap((b) => b.paragraphs.flatMap((p) => p.lines))
      .map((l) => ({ ...l, text: CJK.test(l.text) ? l.text.replace(/\s+/g, "") : l.text.trim() }))
      .map((l) => ({ ...l, unclear: l.confidence <= 45 }))
      .filter((l) => /\p{L}/u.test(l.text) && l.text.length > 1)
      // Coretan kecil yang ragu dibuang. Tulisan sebesar papan tetap ditandai agar tidak terlewat.
      .filter((l) => !l.unclear || (l.bbox.y1 - l.bbox.y0 > photo.height * 0.03 && l.bbox.x1 - l.bbox.x0 > l.bbox.y1 - l.bbox.y0))
      .slice(0, 14);
    onProgress("Menerjemahkan");
    const blocks: SignBlock[] = await Promise.all(
      lines.map(async (l) => ({
        original: l.text,
        translation: l.unclear ? "Tidak terbaca" : await freeTranslate(l.text, from, to),
        unclear: l.unclear,
        box: {
          x: l.bbox.x0 / photo.width,
          y: l.bbox.y0 / photo.height,
          w: (l.bbox.x1 - l.bbox.x0) / photo.width,
          h: (l.bbox.y1 - l.bbox.y0) / photo.height,
        },
      })),
    );
    return { blocks, summary: null, warning: null, engine: "gratis" };
  } finally {
    void worker.terminate();
  }
}

function utterance(text: string, lang: string) {
  const code = LANGS[lang]?.speech ?? lang;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = code;
  u.rate = 0.9;
  const voices = speechSynthesis.getVoices();
  const is = (v: SpeechSynthesisVoice) => v.lang.replace("_", "-");
  const voice = voices.find((v) => is(v) === code) ?? voices.find((v) => is(v).startsWith(code.split("-")[0]));
  if (voice) u.voice = voice;
  return { u, missing: voices.length > 0 && !voice };
}

export function speak(text: string, lang: string): boolean {
  if (!("speechSynthesis" in window)) return false;
  speechSynthesis.cancel();
  speechSynthesis.speak(utterance(text, lang).u);
  return true;
}

/** Selesai setelah kalimat habis dibacakan. false kalau perangkat tidak punya suara bahasa itu. */
export function sayAloud(text: string, lang: string): Promise<boolean> {
  if (!("speechSynthesis" in window)) return Promise.resolve(false);
  const { u, missing } = utterance(text, lang);
  if (missing) return Promise.resolve(false);
  return new Promise((resolve) => {
    // Sebagian browser tidak pernah mengirim "end", jadi ada batas waktu.
    const t = setTimeout(() => resolve(true), Math.min(25_000, 3000 + text.length * 220));
    u.onend = u.onerror = () => { clearTimeout(t); resolve(true); };
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  });
}
