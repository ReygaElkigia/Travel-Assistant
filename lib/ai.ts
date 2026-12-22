import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";

export const MODEL = "claude-opus-5-6";
export const BETAS = ["server-side-fallback-2026-07-01"];

let client: Anthropic | undefined;
export const claude = () => (client ??= new Anthropic());

export function aiEnabled() {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.TUNTUN_AI === "on");
}

export class UserError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

/** Satu permintaan dengan jawaban JSON yang cocok dengan skema. */
export async function ask<T extends z.ZodType>(
  schema: T,
  system: string,
  content: Anthropic.Beta.BetaContentBlockParam[],
  effort: "low" | "medium",
): Promise<z.infer<T>> {
  const res = await claude().beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: BETAS,
    fallbacks: "default",
    system,
    messages: [{ role: "user", content }],
    output_config: { effort, format: betaZodOutputFormat(schema) },
  });
  if (res.stop_reason === "refusal") throw new UserError("Pemandu AI tidak bisa membantu untuk isi ini.", 422);
  if (res.stop_reason !== "end_turn" || !res.parsed_output) {
    throw new UserError("Hasilnya tidak lengkap. Coba sekali lagi.", 502);
  }
  return res.parsed_output as z.infer<T>;
}

export function errorInfo(e: unknown): { message: string; status: number } {
  if (e instanceof UserError) return { message: e.message, status: e.status };
  console.error(e);
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
    return { message: "Akses AI di server ini bermasalah. Hubungi pengelola situs.", status: 503 };
  }
  if (e instanceof Anthropic.RateLimitError) return { message: "Pemandu AI sedang ramai. Coba lagi sebentar.", status: 429 };
  if (e instanceof Anthropic.APIConnectionError) return { message: "Server tidak bisa menghubungi layanan AI. Coba lagi.", status: 502 };
  return { message: "Ada gangguan di server. Coba lagi.", status: 502 };
}

export function fail(e: unknown) {
  const { message, status } = errorInfo(e);
  return Response.json({ error: message }, { status });
}

const hits = new Map<string, { n: number; reset: number }>();

/**
 * Menolak permintaan dari situs lain dan membatasi laju per alamat IP.
 * Penghitungnya ada di memori proses, jadi batas biaya tetap perlu dipasang di Claude Console.
 */
export function guard(req: Request, perMinute = 20) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (origin && new URL(origin).host !== host) throw new UserError("Permintaan ditolak.", 403);

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
  const h = hits.get(ip);
  if (!h || h.reset < now) hits.set(ip, { n: 1, reset: now + 60_000 });
  else if (++h.n > perMinute) throw new UserError("Terlalu banyak permintaan. Tunggu satu menit.", 429);
}

export async function readBody<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new UserError("Permintaan tidak lengkap.");
  return parsed.data;
}
