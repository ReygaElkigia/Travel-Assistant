const DET5 = "detection/PP-OCRv5_mobile_det_infer.onnx";
const v5 = (dir: string, mb: number) => ({
  mb,
  files: [DET5, `recognition/multi/${dir}/v5/${dir}_PP-OCRv5_mobile_rec_infer.onnx`, `recognition/multi/${dir}/v5/ppocrv5_${dir}_dict.txt`],
});

/** Model PaddleOCR per aksara. mb: ukuran unduhan pertama. */
export const MODELS = {
  timur: { mb: 31, files: ["detection/ort/PP-OCRv6_small_det.ort", "recognition/ort/PP-OCRv6_small_rec.ort", "recognition/ppocrv6_dict.txt"] },
  korea: v5("korean", 18),
  thai: v5("th", 13),
  arab: v5("arabic", 13),
  kiril: v5("eslav", 13),
  yunani: v5("el", 13),
  dewanagari: v5("devanagari", 13),
  latin: v5("latin", 13),
};

export type ModelName = keyof typeof MODELS;

const BY_LANG: Record<string, ModelName> = {
  ja: "timur", zh: "timur", "zh-TW": "timur", ko: "korea", th: "thai", ar: "arab", ru: "kiril", el: "yunani", hi: "dewanagari", ne: "dewanagari",
};

/** Huruf bahasa ini tidak lengkap di model mana pun, jadi tetap dibaca Tesseract. */
const TESSERACT_ONLY = new Set(["vi", "km", "lo", "my", "si", "ka"]);

export const modelFor = (lang: string): ModelName | null => (TESSERACT_ONLY.has(lang) ? null : (BY_LANG[lang] ?? "latin"));

export type RawLine = { text: string; confidence: number; x: number; y: number; w: number; h: number };
export type ReaderRequest = { id: number; model: ModelName; bitmap: ImageBitmap };
export type ReaderReply = { id: number } & (
  | { type: "unduh"; mb: number }
  | { type: "baca" }
  | { type: "selesai"; lines: RawLine[] }
  | { type: "gagal"; message: string }
);
