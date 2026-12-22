import { z } from "zod";
import { aiEnabled, ask, fail, guard, readBody, UserError } from "@/lib/ai";
import { getCountry } from "@/lib/countries";

export const maxDuration = 60;

const Out = z.object({
  dos: z.array(z.string()),
  donts: z.array(z.string()),
  tipping: z.string(),
  food: z.string(),
  transport: z.string(),
  worship: z.string(),
});

const cache = new Map<string, z.infer<typeof Out>>();

export async function POST(req: Request) {
  try {
    guard(req, 10);
    if (!aiEnabled()) throw new UserError("AI belum aktif.", 503);
    const { cc } = await readBody(req, z.object({ cc: z.string().length(2) }));
    const country = getCountry(cc);
    if (!country) throw new UserError("Negara ini belum dikenal.", 404);
    let guide = cache.get(country.code);
    if (!guide) {
      guide = await ask(
        Out,
        `Anda pemandu wisata untuk orang Indonesia. Tulis dalam bahasa Indonesia yang singkat dan konkret.
dos dan donts: masing-masing 3 sampai 4 kalimat tentang kebiasaan yang sering membuat wisatawan salah langkah.
tipping, food, transport, worship: masing-masing 1 sampai 2 kalimat. Pada food, bahas makanan halal dan babi. Pada worship, bahas aturan di tempat ibadah.
Tulis hanya yang Anda yakini benar. Jangan menyebut harga atau nomor telepon.`,
        [{ type: "text", text: `Negara tujuan: ${country.name}` }],
        "low",
      );
      cache.set(country.code, guide);
    }
    return Response.json(guide);
  } catch (e) {
    return fail(e);
  }
}
