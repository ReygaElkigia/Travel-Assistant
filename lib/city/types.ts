export type CityJob = {
  id: number; lat: number; lon: number; radius: number; cc: string;
  /** Alamat petak jalan yang juga dipakai petanya, jadi tidak diunduh dua kali. */
  roads: string;
  /** Ada foto udara di bawahnya. */
  photo: boolean;
  /** Mode hemat data: tanpa pohon dan benda jalan. */
  light: boolean;
};
export type City = {
  mesh: ArrayBuffer; count: number;
  /** Titik pertama setiap gedung, ditutup awal benda jalan. */
  starts: Uint32Array;
  /** Titik tengah setiap gedung: x, y dalam meter. */
  spots: Float32Array;
  total: number;
  /** Banyaknya gedung yang tinggi aslinya tercatat. */
  measured: number;
};

export type ModelJob = { id: number; lat: number; lon: number; radius: number; url: string; skip: string[]; budget: number; size: number };
export type Model = {
  url: string;
  /** Posisi 12 byte, arah 4, letak di foto 8. */
  mesh: ArrayBuffer; index: Uint32Array;
  parts: { first: number; count: number; image: ImageBitmap }[];
  /** Kotak 6 meter yang berisi gedung berfoto. */
  cells: Float64Array;
};
export const CELL = 6;
export const cell = (x: number, y: number) => (Math.floor(x / CELL) + 4096) * 8192 + Math.floor(y / CELL) + 4096;
