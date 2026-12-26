export type Place = {
  id: string;
  /** Nama yang bisa dibaca pengguna. */
  name: string;
  /** Nama dan alamat dalam aksara setempat, untuk ditunjukkan ke orang lokal. */
  local?: string;
  localAddress?: string;
  area: string;
  cc: string;
  lat: number;
  lon: number;
};

export type Point = { lat: number; lon: number };

/** Kotak ternormalisasi 0..1 terhadap lebar dan tinggi foto. */
export type Box = { x: number; y: number; w: number; h: number };

/** unclear: ada tulisan di sini, tetapi pembaca tidak yakin isinya. */
export type SignBlock = { original: string; translation: string; box: Box; unclear?: boolean; untranslated?: boolean };

export type SignResult = {
  blocks: SignBlock[];
  summary: string | null;
  warning: string | null;
  engine: "ai" | "gratis";
};

export type Translation = { text: string; latin: string | null; note: string | null; engine: "ai" | "gratis" };

export type ChatMessage = { role: "user" | "assistant"; content: string };
