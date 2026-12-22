import { z } from "zod";
import { aiEnabled, BETAS, claude, errorInfo, fail, guard, MODEL, readBody, UserError } from "@/lib/ai";

export const maxDuration = 60;

const Body = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(8000) }))
    .min(1)
    .max(40),
  place: z.string().max(200).optional(),
  localTime: z.string().max(80).optional(),
});

const SYSTEM = `Anda Tuntun, pemandu wisata pribadi untuk orang Indonesia yang sedang bepergian.
Jawab seperti pemandu yang berjalan di samping mereka: langsung ke hal yang perlu dilakukan sekarang, lalu alasan singkat bila membantu.
Gunakan bahasa yang dipakai pengguna. Tulis paragraf pendek tanpa format markdown. Untuk urutan langkah, pakai baris bernomor biasa.
Bila memberi ucapan untuk orang setempat, tulis aksara aslinya, cara bacanya, dan artinya.
Anda tidak punya data langsung tentang jam buka, harga, jadwal, atau penutupan. Bila jawaban bergantung pada itu, katakan apa yang perlu dicek dan di mana.
Dalam keadaan darurat, dahulukan nomor darurat setempat dan langkah aman.
Aplikasi ini juga punya halaman Kamera untuk menerjemahkan tulisan, Rute untuk peta dan petunjuk jalan, Bicara untuk percakapan dua bahasa, dan Budaya untuk etika setempat. Sarankan bila cocok.`;

export async function POST(req: Request) {
  try {
    guard(req);
    if (!aiEnabled()) throw new UserError("AI belum aktif.", 503);
    const { messages, place, localTime } = await readBody(req, Body);
    if (messages[0].role !== "user" || messages.at(-1)!.role !== "user") throw new UserError("Percakapan tidak valid.");

    const context = [place && `Lokasi atau tujuan pengguna: ${place}.`, localTime && `Waktu setempat: ${localTime}.`]
      .filter(Boolean)
      .join(" ");

    const stream = claude().beta.messages.stream(
      {
        model: MODEL,
        max_tokens: 16000,
        betas: BETAS,
        fallbacks: "default",
        output_config: { effort: "low" },
        system: context ? `${SYSTEM}\n\n${context}` : SYSTEM,
        messages,
      },
      { signal: req.signal },
    );

    const enc = new TextEncoder();
    const line = (o: object) => enc.encode(JSON.stringify(o) + "\n");
    const body = new ReadableStream({
      async start(out) {
        try {
          for await (const ev of stream) {
            if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") out.enqueue(line({ t: ev.delta.text }));
          }
          const { stop_reason } = await stream.finalMessage();
          if (stop_reason === "refusal") out.enqueue(line({ error: "Pemandu tidak bisa menjawab pertanyaan ini." }));
          else if (stop_reason === "max_tokens") out.enqueue(line({ error: "Jawaban terpotong karena terlalu panjang." }));
        } catch (e) {
          if (!req.signal.aborted) out.enqueue(line({ error: errorInfo(e).message }));
        }
        try {
          out.close();
        } catch {
          // Pengguna sudah menutup halaman.
        }
      },
      cancel: () => stream.abort(),
    });
    return new Response(body, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
  } catch (e) {
    return fail(e);
  }
}
