import earcut from "earcut";

export type RGB = [number, number, number];
type XY = [number, number];
export type Ring = XY[];

/** Jenis permukaan, dibaca oleh kartu grafis untuk menggambar jendelanya. */
export const ROOF = 0, HOME = 1, PLAIN = 2, GLASS = 3, OFFICE = 4, SHOP = 5;
/** Ukuran satu titik dalam byte: posisi 12, arah dan jenis 4, letak di dinding 8, warna 4. */
export const STRIDE = 28;

/** Kumpulan segitiga yang tumbuh sesuai kebutuhan. */
export class Mesh {
  count = 0;
  private bytes = new ArrayBuffer(STRIDE * 60_000);
  private f = new Float32Array(this.bytes);
  private i = new Int8Array(this.bytes);
  private u = new Uint8Array(this.bytes);

  add(x: number, y: number, z: number, n: ArrayLike<number>, kind: number, a: number, b: number, color: RGB, seed: number) {
    const at = this.count * STRIDE;
    if (at + STRIDE > this.bytes.byteLength) {
      const more = new ArrayBuffer(this.bytes.byteLength * 2);
      new Uint8Array(more).set(this.u);
      this.bytes = more;
      this.f = new Float32Array(more);
      this.i = new Int8Array(more);
      this.u = new Uint8Array(more);
    }
    this.f.set([x, y, z], at / 4);
    this.i.set([n[0] * 127, n[1] * 127, n[2] * 127, kind], at + 12);
    this.f.set([a, b], at / 4 + 4);
    this.u.set([color[0], color[1], color[2], seed], at + 24);
    this.count++;
  }

  take() {
    return this.bytes.slice(0, this.count * STRIDE);
  }
}

export type Solid = {
  /** Ring pertama garis luarnya, sisanya lubang. Dalam meter, x ke timur dan y ke utara. */
  rings: Ring[];
  base: number;
  top: number;
  roof: string;
  roofHeight?: number;
  /** Arah turunnya atap miring, dalam derajat dari utara. */
  facing?: number;
  across?: boolean;
  wall: RGB;
  cap: RGB;
  kind: number;
  seed: number;
};

export const area = (r: Ring) => {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return a / 2;
};

export const middle = (r: Ring): XY => {
  const s = r.reduce((o, p) => [o[0] + p[0], o[1] + p[1]], [0, 0]);
  return [s[0] / r.length, s[1] / r.length];
};

/** Kotak terkecil yang memuat denahnya: sumbu panjang, dan setengah panjang serta lebarnya. */
function frame(ring: Ring) {
  let best = { size: Infinity, c: [0, 0] as XY, l: [1, 0] as XY, a: 1, b: 1 };
  for (let i = 0; i < Math.min(ring.length, 48); i++) {
    const [p, q] = [ring[i], ring[(i + 1) % ring.length]];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len < 0.5) continue;
    const l: XY = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
    let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const [x, y] of ring) {
      const [u, v] = [x * l[0] + y * l[1], y * l[0] - x * l[1]];
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const size = (u1 - u0) * (v1 - v0);
    if (size >= best.size) continue;
    const [u, v] = [(u0 + u1) / 2, (v0 + v1) / 2];
    const c: XY = [u * l[0] - v * l[1], u * l[1] + v * l[0]];
    best = u1 - u0 >= v1 - v0 ? { size, c, l, a: (u1 - u0) / 2, b: (v1 - v0) / 2 } : { size, c, l: [-l[1], l[0]], a: (v1 - v0) / 2, b: (u1 - u0) / 2 };
  }
  return best;
}

/** Garis batas bidang atap: p*x + q*y >= c. */
type Edge = [number, number, number];
type Face = { inside: Edge[]; z: (p: number, q: number) => number };

/** Bidang-bidang atap dalam sumbu gedungnya: p sepanjang bubungan, q melintang. Tinggi 0 di tepi dan 1 di puncak. */
function faces(shape: string, a: number, b: number): Face[] | null {
  const both = (list: (s: number) => Face[]) => [1, -1].flatMap(list);
  switch (shape) {
    case "gabled": case "saltbox":
      return both((s) => [{ inside: [[0, s, 0]], z: (_, q) => 1 - (s * q) / b }]);
    case "round":
      return both((s) => [0, 1, 2, 3].map((i) => {
        const [q0, q1] = [i / 4, (i + 1) / 4];
        const [z0, z1] = [Math.sqrt(1 - q0 * q0), Math.sqrt(1 - q1 * q1)];
        return { inside: [[0, s, q0 * b], [0, -s, -q1 * b]], z: (_, q) => z0 + ((s * q) / b - q0) * 4 * (z1 - z0) };
      }));
    case "gambrel":
      return both((s) => [
        { inside: [[0, s, 0], [0, -s, -0.6 * b]], z: (_, q) => 1 - ((s * q) / b / 0.6) * 0.35 },
        { inside: [[0, s, 0.6 * b]], z: (_, q) => ((1 - (s * q) / b) / 0.4) * 0.65 },
      ]);
    case "hipped": case "half_hipped": case "mansard": {
      const w = shape === "mansard" ? 0.35 * b : b;
      const flat: Face[] = shape === "mansard" ? [{ inside: [[0, 1, w - b], [0, -1, w - b], [1, 0, w - a], [-1, 0, w - a]], z: () => 1 }] : [];
      return [...flat, ...both((s) => [
        { inside: [[0, s, b - w], [1, s, b - a], [-1, s, b - a]], z: (_: number, q: number) => (b - s * q) / w },
        { inside: [[s, 0, a - w], [s, 1, a - b], [s, -1, a - b]], z: (p: number) => (a - s * p) / w },
      ])];
    }
  }
  return null;
}

function clip(ring: Ring, [p, q, c]: Edge): Ring {
  const out: Ring = [];
  for (let i = 0; i < ring.length; i++) {
    const [s, e] = [ring[i], ring[(i + 1) % ring.length]];
    const [ds, de] = [p * s[0] + q * s[1] - c, p * e[0] + q * e[1] - c];
    if (ds >= 0) out.push(s);
    if (ds >= 0 !== de >= 0) out.push([s[0] + ((e[0] - s[0]) * ds) / (ds - de), s[1] + ((e[1] - s[1]) * ds) / (ds - de)]);
  }
  return out;
}

function fill(rings: Ring[], each: (a: XY, b: XY, c: XY) => void) {
  const holes: number[] = [];
  const flat: number[] = [];
  rings.forEach((r, i) => {
    if (i) holes.push(flat.length / 2);
    r.forEach((p) => flat.push(p[0], p[1]));
  });
  const t = earcut(flat, holes);
  const at = (i: number): XY => [flat[i * 2], flat[i * 2 + 1]];
  for (let i = 0; i < t.length; i += 3) each(at(t[i]), at(t[i + 1]), at(t[i + 2]));
}

/** Lengkung kubah dan sejenisnya: seberapa lebar pada ketinggian tertentu. */
const PROFILE: Record<string, XY[]> = {
  pyramidal: [[1, 0], [0, 1]],
  cone: [[1, 0], [0, 1]],
  dome: [0, 1, 2, 3, 4, 5, 6].map((i) => [Math.cos((i / 12) * Math.PI), Math.sin((i / 12) * Math.PI)]),
  onion: [[1, 0], [1.13, 0.16], [1.16, 0.28], [1.02, 0.44], [0.68, 0.6], [0.3, 0.76], [0.09, 0.9], [0, 1]],
};

/** Menambahkan satu gedung, atau satu bagian gedung, dengan dinding dan atapnya. */
export function solid(m: Mesh, s: Solid) {
  const outer = area(s.rings[0]) < 0 ? [...s.rings[0]].reverse() : s.rings[0];
  const rings = [outer, ...s.rings.slice(1).map((r) => (area(r) > 0 ? [...r].reverse() : r))];
  const { c, l, a, b } = frame(outer);
  const profile = PROFILE[s.roof];
  const slanted = s.roof === "skillion";
  const parts = profile || slanted || b < 0.8 ? null : s.across ? faces(s.roof, b, a) : faces(s.roof, a, b);
  const axis: XY = s.across ? [-l[1], l[0]] : l;
  const local = ([x, y]: XY): XY => [(x - c[0]) * axis[0] + (y - c[1]) * axis[1], (y - c[1]) * axis[0] - (x - c[0]) * axis[1]];

  const total = s.top - s.base;
  const usual = s.roof === "dome" ? b : s.roof === "onion" ? b * 2.4 : profile ? b * 1.2 : slanted ? Math.min(2.5, b * 0.5) : Math.min(4.5, b * 0.75);
  const rise = profile || parts || slanted ? Math.min(total, s.roofHeight || Math.min(usual, total * (profile ? 1 : 0.5))) : 0;
  const eave = s.top - rise;

  // Atap miring satu arah: tertinggi di sisi yang berlawanan dengan arah turunnya.
  const r = ((s.facing ?? 0) * Math.PI) / 180;
  const down: XY = s.facing === undefined ? [-l[1], l[0]] : [Math.sin(r), Math.cos(r)];
  const along = outer.map((p) => p[0] * down[0] + p[1] * down[1]);
  const [lo, hi] = [Math.min(...along), Math.max(...along)];
  const height = (p: XY): number => {
    if (slanted) return eave + (rise * (hi - p[0] * down[0] - p[1] * down[1])) / Math.max(0.1, hi - lo);
    if (!parts) return eave;
    const [u, v] = local(p);
    let near = parts[0];
    let miss = Infinity;
    for (const f of parts) {
      const out = Math.max(0, ...f.inside.map(([x, y, k]) => k - x * u - y * v));
      if (out < miss) [near, miss] = [f, out];
    }
    return eave + rise * Math.max(0, Math.min(1, near.z(u, v)));
  };

  // Dinding. Jendela dan lantainya dibagi rata supaya tidak ada yang terpotong.
  const wallTop = eave - s.base;
  if (wallTop > 0.05 || parts || slanted) {
    const floors = Math.max(1, Math.round(wallTop / 3.2));
    const space = s.kind === GLASS ? 1.6 : s.kind === OFFICE ? 3 : 2.6;
    for (const ring of rings) {
      for (let i = 0; i < ring.length; i++) {
        const [p, q] = [ring[i], ring[(i + 1) % ring.length]];
        const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
        const len = Math.hypot(dx, dy);
        if (len < 0.05) continue;
        const n = [dy / len, -dx / len, 0];
        const kind = len < 1.5 || wallTop < 2.2 ? PLAIN : s.kind;
        const cols = Math.max(1, Math.round(len / space));
        const put = (v: XY, z: number, u: number, k: number) => m.add(v[0], v[1], z, n, k, u, ((z - s.base) / Math.max(0.1, wallTop)) * floors, s.wall, s.seed);
        if (wallTop > 0.05) {
          put(p, s.base, 0, kind); put(q, s.base, cols, kind); put(q, eave, cols, kind);
          put(p, s.base, 0, kind); put(q, eave, cols, kind); put(p, eave, 0, kind);
        }
        if (!parts && !slanted) continue;
        const cuts = [0, 1];
        if (parts) {
          const [lp, lq] = [local(p), local(q)];
          for (const f of parts) for (const [x, y, k] of f.inside) {
            const [d0, d1] = [x * lp[0] + y * lp[1] - k, x * lq[0] + y * lq[1] - k];
            if (d0 * d1 < 0) cuts.push(d0 / (d0 - d1));
          }
          cuts.sort((x, y) => x - y);
        }
        for (let j = 1; j < cuts.length; j++) {
          const [u, v] = [cuts[j - 1], cuts[j]].map((t): XY => [p[0] + dx * t, p[1] + dy * t]);
          const [zu, zv] = [height(u), height(v)];
          if (Math.max(zu, zv) - eave < 0.03) continue;
          put(u, eave, 0, PLAIN); put(v, eave, 0, PLAIN); put(v, zv, 0, PLAIN);
          put(u, eave, 0, PLAIN); put(v, zv, 0, PLAIN); put(u, zu, 0, PLAIN);
        }
      }
    }
  }

  if (profile) {
    const o = middle(outer);
    const smooth = s.roof === "dome" || s.roof === "onion";
    for (let j = 1; j < profile.length; j++) {
      const [[r0, h0], [r1, h1]] = [profile[j - 1], profile[j]];
      for (let i = 0; i < outer.length; i++) {
        const [p, q] = [outer[i], outer[(i + 1) % outer.length]];
        const at = (v: XY, k: number, h: number) => [o[0] + (v[0] - o[0]) * k, o[1] + (v[1] - o[1]) * k, eave + rise * h];
        const normal = (v: XY, h: number) => {
          const [dx, dy] = [v[0] - o[0], v[1] - o[1]];
          const d = Math.hypot(dx, dy) || 1;
          const up = s.roof === "onion" ? h * 0.6 : h;
          const side = Math.sqrt(Math.max(0, 1 - up * up));
          return [(dx / d) * side, (dy / d) * side, up];
        };
        const corners: [number[], number[]][] = [[at(p, r0, h0), normal(p, h0)], [at(q, r0, h0), normal(q, h0)], [at(q, r1, h1), normal(q, h1)], [at(p, r1, h1), normal(p, h1)]];
        const face = cross(corners[0][0], corners[1][0], r1 > 0 ? corners[2][0] : corners[3][0]);
        for (const k of r1 > 0 ? [0, 1, 2, 0, 2, 3] : [0, 1, 3]) {
          const [v, n] = corners[k];
          m.add(v[0], v[1], v[2], smooth ? n : face, PLAIN, 0, 0, s.cap, s.seed);
        }
      }
    }
    return;
  }

  const top = (list: Ring[], z: (p: XY) => number) => fill(list, (p, q, t) => {
    const [x, y, w] = [p, q, t].map((v) => [v[0], v[1], z(v)]);
    const n = cross(x, y, w);
    const up = n[2] < 0 ? n.map((k) => -k) : n;
    for (const v of [x, y, w]) m.add(v[0], v[1], v[2], up, ROOF, 0, 0, s.cap, s.seed);
  });
  if (!parts) {
    // Atap datar gedung besar sedikit lebih rendah dari dindingnya, seperti pagar atap sungguhan.
    const lip = !slanted && s.kind !== PLAIN && total > 6 && a * b > 12 ? 0.5 : 0;
    return top(rings, (p) => height(p) - lip);
  }
  const mine = rings.map((x) => x.map(local));
  const back = ([u, v]: XY): XY => [c[0] + u * axis[0] - v * axis[1], c[1] + u * axis[1] + v * axis[0]];
  for (const f of parts) {
    const cut = mine.map((x) => f.inside.reduce(clip, x)).filter((x, i) => x.length > 2 || i === 0);
    if (cut[0].length < 3) continue;
    top(cut.map((x) => x.map(back)), (p) => eave + rise * Math.max(0, Math.min(1, f.z(...local(p)))));
  }
}

export function cross(a: number[], b: number[], c: number[]) {
  const [u, v] = [b.map((x, i) => x - a[i]), c.map((x, i) => x - a[i])];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const d = Math.hypot(...n) || 1;
  return n.map((x) => x / d);
}

/** Balok untuk tiang, bangku, dan lampu. */
export function box(m: Mesh, [x, y]: XY, w: number, d: number, from: number, to: number, turn: number, color: RGB) {
  const [s, c] = [Math.sin(turn), Math.cos(turn)];
  const ring = [[-w, -d], [w, -d], [w, d], [-w, d]].map(([i, j]): XY => [x + (i * c - j * s) / 2, y + (i * s + j * c) / 2]);
  solid(m, { rings: [ring], base: from, top: to, roof: "flat", wall: color, cap: color, kind: PLAIN, seed: 0 });
}

const T = (1 + Math.sqrt(5)) / 2;
const BALL = [[-1, T, 0], [1, T, 0], [-1, -T, 0], [1, -T, 0], [0, -1, T], [0, 1, T], [0, -1, -T], [0, 1, -T], [T, 0, -1], [T, 0, 1], [-T, 0, -1], [-T, 0, 1]].map((v) => v.map((x) => x / Math.hypot(1, T)));
const SIDES = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];

/** Pohon dengan batang dan dua gumpal daun. seed 0..255 membedakan ukuran dan warnanya. */
export function tree(m: Mesh, [x, y]: XY, seed: number) {
  const size = 0.8 + (seed / 255) * 0.6;
  const turn = seed;
  box(m, [x, y], 0.35 * size, 0.35 * size, 0, 2.6 * size, turn, [110, 88, 66]);
  const green: RGB = [92 + (seed % 7) * 5, 128 + (seed % 5) * 6, 70 + (seed % 3) * 6];
  for (const [dx, dy, z, r] of [[0, 0, 4.4, 2.2], [0.9, 0.5, 5.6, 1.6]]) {
    const [cx, cy] = [x + (dx * Math.cos(turn) - dy * Math.sin(turn)) * size, y + (dx * Math.sin(turn) + dy * Math.cos(turn)) * size];
    for (const f of SIDES) for (const i of f) {
      const v = BALL[i];
      m.add(cx + v[0] * r * size, cy + v[1] * r * size, (z + v[2] * r) * size, v, PLAIN, 0, 0, green, seed);
    }
  }
}
