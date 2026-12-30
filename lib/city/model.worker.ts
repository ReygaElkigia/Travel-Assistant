import { cell, type Model, type ModelJob } from "./types";

/* Gedung 3D berfoto dari Project PLATEAU, proyek kota digital pemerintah Jepang. Berkasnya 3D Tiles dengan kompresi Draco. */

type Node = { boundingVolume: { region?: number[] }; content?: { uri?: string; url?: string }; children?: Node[] };
type Gltf = {
  extensions?: { CESIUM_RTC?: { center: number[] } };
  nodes: { mesh?: number; translation?: number[]; matrix?: number[] }[];
  meshes: { primitives: { material?: number; extensions?: { KHR_draco_mesh_compression?: { bufferView: number; attributes: Record<string, number> } } }[] }[];
  materials?: { pbrMetallicRoughness?: { baseColorTexture?: { index: number } } }[];
  textures?: { source?: number; extensions?: { EXT_texture_webp?: { source: number } } }[];
  images?: { bufferView: number; mimeType: string }[];
  bufferViews: { byteOffset?: number; byteLength: number }[];
};
/* eslint-disable @typescript-eslint/no-explicit-any -- pustaka Draco tidak punya tipe */
let draco: Promise<any> | undefined;
const decoder = () => (draco ??= Promise.all([
  fetch("/draco/decoder.js").then((r) => r.text()), fetch("/draco/decoder.wasm").then((r) => r.arrayBuffer()),
]).then(([code, wasmBinary]) => new Function(`${code};return DracoDecoderModule`)()({ wasmBinary })));

const R = Math.PI / 180;
/** Matriks dari koordinat bumi ke meter di sekitar titik pusat: timur, utara, atas. */
function local(lat: number, lon: number) {
  const [sa, ca, so, co] = [Math.sin(lat * R), Math.cos(lat * R), Math.sin(lon * R), Math.cos(lon * R)];
  const n = 6_378_137 / Math.sqrt(1 - 0.00669437999014 * sa * sa);
  const o = [n * ca * co, n * ca * so, n * (1 - 0.00669437999014) * sa];
  return (x: number, y: number, z: number) => {
    const [dx, dy, dz] = [x - o[0], y - o[1], z - o[2]];
    return [-so * dx + co * dy, -sa * co * dx - sa * so * dy + ca * dz, ca * co * dx + ca * so * dy + sa * dz];
  };
}

/** Daun-daun pohon petak yang menyentuh lingkaran, dari yang terdekat. */
function leaves(root: Node, job: ModelJob) {
  const out: { uri: string; d: number }[] = [];
  const k = 111_320;
  const walk = (n: Node) => {
    const g = n.boundingVolume.region;
    let d = 0;
    if (g) {
      const [w, s, e, t] = g.map((v) => v / R);
      d = Math.hypot(Math.max(w - job.lon, 0, job.lon - e) * k * Math.cos(job.lat * R), Math.max(s - job.lat, 0, job.lat - t) * k);
      if (d > job.radius) return;
      d += Math.hypot(((w + e) / 2 - job.lon) * k * Math.cos(job.lat * R), ((s + t) / 2 - job.lat) * k) / 1000;
    }
    const uri = n.content?.uri ?? n.content?.url;
    if (n.children?.length) n.children.forEach(walk);
    else if (uri) out.push({ uri, d });
  };
  walk(root);
  return out.sort((a, b) => a.d - b.d);
}

async function read(url: string, data: ArrayBuffer, job: ModelJob): Promise<Model | null> {
  const D = await decoder();
  const v = new DataView(data);
  const start = v.getUint32(0, true) === 0x6d643362 ? 28 + [12, 16, 20, 24].reduce((s, i) => s + v.getUint32(i, true), 0) : 0;
  const size = v.getUint32(start + 12, true);
  const g: Gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(data, start + 20, size)));
  const bin = start + 20 + size + 8;
  const view = (i: number) => new Uint8Array(data, bin + (g.bufferViews[i].byteOffset ?? 0), g.bufferViews[i].byteLength);
  const node = g.nodes.find((n) => n.mesh !== undefined);
  const t = node?.translation ?? node?.matrix?.slice(12, 15) ?? [0, 0, 0];
  const rtc = g.extensions?.CESIUM_RTC?.center ?? [0, 0, 0];
  const place = local(job.lat, job.lon);

  type Prim = { pos: Float32Array; nor: Float32Array | null; uv: Float32Array | null; ids: Float32Array | null; index: Uint32Array; image: number };
  const prims: Prim[] = [];
  const dec = new D.Decoder();
  for (const p of g.meshes.flatMap((m) => m.primitives)) {
    const x = p.extensions?.KHR_draco_mesh_compression;
    if (!x) continue;
    const bytes = view(x.bufferView);
    const mesh = new D.Mesh();
    if (!dec.DecodeArrayToMesh(bytes, bytes.length, mesh).ok()) continue;
    const n = mesh.num_points();
    const get = (id: number | undefined, dim: number) => {
      if (id === undefined) return null;
      const len = n * dim * 4;
      const ptr = D._malloc(len);
      dec.GetAttributeDataArrayForAllPoints(mesh, dec.GetAttributeByUniqueId(mesh, id), D.DT_FLOAT32, len, ptr);
      const out = new Float32Array(D.HEAPF32.buffer, ptr, n * dim).slice();
      D._free(ptr);
      return out;
    };
    const a = x.attributes;
    const len = mesh.num_faces() * 12;
    const ptr = D._malloc(len);
    dec.GetTrianglesUInt32Array(mesh, len, ptr);
    const index = new Uint32Array(D.HEAPF32.buffer, ptr, mesh.num_faces() * 3).slice();
    D._free(ptr);
    const tex = p.material === undefined ? undefined : g.materials?.[p.material]?.pbrMetallicRoughness?.baseColorTexture?.index;
    const from = tex === undefined ? undefined : g.textures?.[tex];
    prims.push({ pos: get(a.POSITION, 3)!, nor: get(a.NORMAL, 3), uv: get(a.TEXCOORD_0, 2), ids: get(a._BATCHID ?? a._FEATURE_ID_0, 1), index, image: from?.extensions?.EXT_texture_webp?.source ?? from?.source ?? -1 });
    D.destroy(mesh);
  }
  D.destroy(dec);

  // Tingginya dihitung dari permukaan laut. Peta ini datar, jadi setiap gedung diturunkan sampai menyentuh tanah.
  const floor = new Map<number, number>();
  const shot = new Set<number>();
  for (const p of prims) for (let i = 0; i < p.pos.length / 3; i++) {
    const [x, y, z] = place(p.pos[i * 3] + t[0] + rtc[0], -(p.pos[i * 3 + 2] + t[2]) + rtc[1], p.pos[i * 3 + 1] + t[1] + rtc[2]);
    p.pos.set([x, y, z], i * 3);
    const id = p.ids?.[i] ?? 0;
    if (z < (floor.get(id) ?? Infinity)) floor.set(id, z);
    if (p.image >= 0 && p.uv) shot.add(id);
  }

  // Gedung yang belum difoto tetap memakai gambar biasa, yang jendelanya lebih jelas.
  const use = prims.filter((p) => p.image >= 0 && p.uv);
  const total = use.reduce((s, p) => s + p.pos.length / 3, 0);
  if (!total) return null;
  const mesh = new ArrayBuffer(total * 24);
  const f = new Float32Array(mesh);
  const b = new Int8Array(mesh);
  const cells = new Set<number>();
  const parts: Model["parts"] = [];
  const index: number[] = [];
  let at = 0;
  for (const image of new Set(use.map((p) => p.image))) {
    const group = use.filter((p) => p.image === image);
    const first = index.length;
    for (const p of group) {
      const n = p.pos.length / 3;
      for (let i = 0; i < n; i++) {
        const id = p.ids?.[i] ?? 0;
        const [x, y, z] = p.pos.subarray(i * 3, i * 3 + 3);
        f.set([x, y, z - floor.get(id)!], (at + i) * 6);
        const nv = p.nor ? place2(place, p.nor[i * 3], -p.nor[i * 3 + 2], p.nor[i * 3 + 1]) : [0, 0, 1];
        b.set([nv[0] * 127, nv[1] * 127, nv[2] * 127, 0], (at + i) * 24 + 12);
        f.set([p.uv![i * 2], p.uv![i * 2 + 1]], (at + i) * 6 + 4);
      }
      for (let i = 0; i < p.index.length; i += 3) {
        const v = [0, 1, 2].map((k) => p.index[i + k]);
        index.push(v[0] + at, v[1] + at, v[2] + at);
        const xs = v.map((k) => p.pos[k * 3]);
        const ys = v.map((k) => p.pos[k * 3 + 1]);
        const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        // Hanya permukaan mendatar yang menandai denahnya.
        if ((x1 - x0) * (y1 - y0) < 1) continue;
        for (let x = x0; x <= x1 + 5.9; x += 6) for (let y = y0; y <= y1 + 5.9; y += 6) cells.add(cell(Math.min(x, x1), Math.min(y, y1)));
      }
      at += n;
    }
    const src = g.images![image];
    const blob = new Blob([view(src.bufferView)], { type: src.mimeType });
    parts.push({ first, count: index.length - first, image: await shrink(blob, job.size) });
  }
  return { url, mesh, index: new Uint32Array(index), parts, cells: new Float64Array(cells) };
}

const place2 = (place: ReturnType<typeof local>, x: number, y: number, z: number) => {
  const [o, p] = [place(0, 0, 0), place(x, y, z)];
  return [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
};

async function shrink(blob: Blob, max: number) {
  const full = await createImageBitmap(blob);
  if (Math.max(full.width, full.height) <= max) return full;
  const k = max / Math.max(full.width, full.height);
  const small = await createImageBitmap(full, { resizeWidth: Math.round(full.width * k), resizeHeight: Math.round(full.height * k), resizeQuality: "medium" });
  full.close();
  return small;
}

const sets = new Map<string, Promise<Node>>();
const scope = self as unknown as { onmessage: (e: MessageEvent<ModelJob>) => void; postMessage: (m: unknown, t?: Transferable[]) => void };
scope.onmessage = async ({ data: job }) => {
  let error: string | undefined;
  try {
    if (!sets.has(job.url)) sets.set(job.url, fetch(job.url).then((r) => r.json()).then((j) => j.root));
    const list = leaves(await sets.get(job.url)!, job).filter((l) => !job.skip.includes(new URL(l.uri, job.url).href));
    let spent = 0;
    for (const { uri } of list) {
      const url = new URL(uri, job.url).href;
      const r = await fetch(url);
      if (!r.ok) continue;
      const size = Number(r.headers.get("content-length") ?? 0);
      if (spent && spent + size > job.budget) {
        await r.body?.cancel();
        break;
      }
      const data = await r.arrayBuffer();
      spent += data.byteLength;
      const model = await read(url, data, job);
      if (model) scope.postMessage({ id: job.id, model }, [model.mesh, model.index.buffer, model.cells.buffer, ...model.parts.map((p) => p.image)]);
    }
  } catch (e) {
    error = String(e);
  }
  scope.postMessage({ id: job.id, done: true, error });
};
