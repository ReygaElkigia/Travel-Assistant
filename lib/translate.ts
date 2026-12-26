import { LANGS } from "./countries";
import { readLines, type Line } from "./reader";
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

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&#10;": " " };
const decode = (s: string) => s.replace(/&(?:amp|lt|gt|quot|#39|#10);/g, (e) => ENTITIES[e]);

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
  let out = decode(String(data.responseData.translatedText)).trim();
  // Memori terjemahan kadang menambah tanda tanya yang tidak ada di sumbernya.
  if (!/[?？؟]/.test(text)) out = out.replace(/\s*[?？]$/, "");
  cache.set(key, out);
  return out;
}

export async function translate(text: string, from: string, to: string): Promise<Translation> {
  if (await hasAi()) return post<Translation>("/api/translate", { text, from, to });
  return { text: await freeTranslate(text, from, to), latin: null, note: null, engine: "gratis" };
}

export type Photo = { url: string; blob: Blob; width: number; height: number };
export type Crop = { x: number; y: number; w: number; h: number };

/**
 * Mengecilkan foto. Claude memakai sisi terpanjang 1568 px supaya koordinatnya cocok langsung;
 * pembaca di perangkat memakai foto lebih besar agar tulisan kecil tetap tajam.
 */
export async function toPhoto(src: CanvasImageSource, c: Crop, ai: boolean): Promise<Photo> {
  const k = Math.min(1, (ai ? 1568 : 2000) / Math.max(c.w, c.h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(c.w * k);
  canvas.height = Math.round(c.h * k);
  canvas.getContext("2d")!.drawImage(src, c.x, c.y, c.w, c.h, 0, 0, canvas.width, canvas.height);
  const { width, height } = canvas;
  const blob = await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("Foto gagal diambil. Coba lagi."))), "image/jpeg", 0.9));
  // iOS menahan memori kanvas sampai ukurannya dikosongkan.
  canvas.width = canvas.height = 0;
  return { url: URL.createObjectURL(blob), blob, width, height };
}

const toBase64 = (b: Blob) =>
  new Promise<string>((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1]);
    r.onerror = () => no(new Error("Foto gagal dibuka. Coba lagi."));
    r.readAsDataURL(b);
  });

/** Menjalankan tugas beberapa sekaligus, supaya layanan gratis tidak menolak karena terlalu ramai. */
async function pool<T, R>(items: T[], size: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await run(items[i]);
    }
  }));
  return out;
}

const LATIN_ONLY = /^[\p{Script=Latin}\P{L}]+$/u;
const NON_LATIN = new Set(["ja", "ko", "zh", "zh-TW", "th", "ar", "ru", "hi", "ne", "el", "km", "lo", "my", "si", "ka"]);

/** Hasil baca terakhir. Ganti bahasa tujuan atau coba lagi tidak perlu membaca ulang foto. */
let lastRead: { blob: Blob; from: string; lines: Line[] } | undefined;

export async function readSign(
  photo: Photo,
  from: string,
  to: string,
  place: string | undefined,
  onProgress: (label: string) => void,
): Promise<SignResult> {
  if (await hasAi()) {
    onProgress("Membaca dan menerjemahkan");
    return post<SignResult>("/api/vision", { image: await toBase64(photo.blob), width: photo.width, height: photo.height, to, place });
  }

  if (lastRead?.blob !== photo.blob || lastRead.from !== from) {
    lastRead = { blob: photo.blob, from, lines: await readLines(photo.blob, from, photo.height, onProgress) };
  }
  const { lines } = lastRead;
  onProgress("Menerjemahkan");
  let failure = "";
  const blocks = await pool(lines, 4, async (l): Promise<SignBlock> => {
    const box = { x: l.x / photo.width, y: l.y / photo.height, w: l.w / photo.width, h: l.h / photo.height };
    if (l.unclear) return { original: l.text, translation: "Tidak terbaca", unclear: true, box };
    // Papan di Asia sering memuat baris bahasa Inggris.
    const source = NON_LATIN.has(from) && LATIN_ONLY.test(l.text) ? "en" : from;
    try {
      return { original: l.text, translation: await freeTranslate(l.text, source, to), box };
    } catch (e) {
      failure = (e as Error).message;
      return { original: l.text, translation: l.text, untranslated: true, box };
    }
  });
  const missed = blocks.filter((b) => b.untranslated).length;
  if (missed && missed === blocks.filter((b) => !b.unclear).length) throw new Error(failure);
  return { blocks, summary: null, warning: missed ? `${missed} baris belum diterjemahkan. ${failure}` : null, engine: "gratis" };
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
