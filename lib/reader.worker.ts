import { PaddleOcrService } from "ppu-paddle-ocr/web";
import { MODELS, type ModelName, type ReaderReply, type ReaderRequest } from "./reader-models";

/** Versi model dikunci supaya hasil tidak berubah tiba-tiba. */
const BASE = "https://huggingface.co/snowfluke/ppu-paddle-ocr-models/resolve/b703cc4d45acb2fd6efa0f1de1abc2c6d2938730";
const CACHE = "tuntun-pembaca-1";

let current: { model: ModelName; service: Promise<PaddleOcrService> } | undefined;

const send = (m: ReaderReply) => self.postMessage(m);

/** Mengunduh berkas model sekali, lalu memakai simpanan di perangkat. */
async function load(model: ModelName, onMb: (mb: number) => void) {
  const cache = await caches.open(CACHE).catch(() => undefined);
  let bytes = 0;
  return Promise.all(
    MODELS[model].files.map(async (file) => {
      const url = `${BASE}/${file}`;
      const hit = await cache?.match(url).catch(() => undefined);
      if (hit) return hit.arrayBuffer();
      const res = await fetch(url, { referrerPolicy: "no-referrer" });
      if (!res.ok || !res.body) throw new Error(`Unduhan gagal: ${res.status}`);
      const parts: Uint8Array<ArrayBuffer>[] = [];
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        bytes += value.length;
        onMb(bytes / 1e6);
      }
      const blob = new Blob(parts);
      // Penyimpanan penuh atau diblokir: tetap jalan, hanya diunduh lagi lain kali.
      await cache?.put(url, new Response(blob)).catch(() => {});
      return blob.arrayBuffer();
    }),
  );
}

/**
 * Pustaka ini menganggap peluang berapa pun di atas nol sebagai tulisan, sehingga garis dan bingkai papan
 * menyatu dengan hurufnya. PaddleOCR aslinya memakai ambang. Nilai 0,15 dipilih dari uji pada foto papan dan menu.
 */
const FAINT = 0.15;
function ignoreFaint(service: PaddleOcrService) {
  type Detector = { postprocessDetection: (map: Float32Array, ...rest: unknown[]) => unknown };
  const detector = (service as unknown as { detector: Detector }).detector;
  const original = detector.postprocessDetection.bind(detector);
  detector.postprocessDetection = (map, ...rest) => original(map.map((p) => (p < FAINT ? 0 : p)), ...rest);
}

async function open(model: ModelName, onMb: (mb: number) => void) {
  const [detection, recognition, charactersDictionary] = await load(model, onMb);
  const service = new PaddleOcrService({
    model: { detection, recognition, charactersDictionary },
    detection: { maxSideLength: 1280 },
    processing: { engine: "canvas-native" },
    session: { executionProviders: ["wasm"], graphOptimizationLevel: "all" },
  });
  await service.initialize();
  ignoreFaint(service);
  return service;
}

self.onmessage = async ({ data }: MessageEvent<ReaderRequest>) => {
  const { id, model, bitmap } = data;
  try {
    if (current?.model !== model) {
      // Hanya satu model di memori, karena memori ponsel terbatas.
      const old = current;
      current = undefined;
      await old?.service.then((s) => s.destroy()).catch(() => {});
      current = { model, service: open(model, (mb) => send({ id, type: "unduh", mb })) };
    }
    const service = await current.service;
    send({ id, type: "baca" });
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
    const r = await service.recognize(canvas, { flatten: true, strategy: "per-box", noCache: true, minimumConfidence: 0 });
    send({
      id,
      type: "selesai",
      lines: r.results.map((l) => ({ text: l.text, confidence: l.confidence, x: l.box.x, y: l.box.y, w: l.box.width, h: l.box.height })),
    });
  } catch (e) {
    current = undefined;
    send({ id, type: "gagal", message: String((e as Error)?.message ?? e) });
  } finally {
    bitmap.close();
  }
};
