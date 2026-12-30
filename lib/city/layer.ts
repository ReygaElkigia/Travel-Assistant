import type { CustomLayerInterface, Map as MlMap } from "maplibre-gl";
import type { Point } from "../types";
import { STRIDE } from "./mesh";
import { cell, type City, type Model } from "./types";

type Gl = WebGL2RenderingContext;
type Origin = { x: number; y: number; m: number; lat: number; lon: number };
export type Photo = { tiles: { image: ImageBitmap; x: number; y: number }[]; side: number; /** Dari meter ke letak di foto: skala dan geser. */ scale: number; dx: number; dy: number };

/** Gedung yang menutupi garis rute ditembus: titik gedung diproyeksikan dari kamera ke tanah, lalu dibandingkan dengan rute. */
const COMMON = `#version 300 es
precision highp float;
uniform vec3 u_eye; uniform vec2 u_way[9]; uniform int u_ways; uniform vec2 u_focus; uniform float u_clear;
float bayer(vec2 p) { ivec2 i = ivec2(p) & 3; int t[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); return (float(t[i.y * 4 + i.x]) + 0.5) / 16.0; }
void peek(vec3 p) {
  if (u_eye.z < 5.0 || p.z < 0.6) return;
  // Gedung tinggi tepat di depan kamera dihilangkan, supaya titik yang dilihat tidak tertutup.
  float reach = distance(u_eye, vec3(u_focus, 0.0));
  if (smoothstep(0.42, 0.6, distance(p, u_eye) / reach) < bayer(gl_FragCoord.xy)) discard;
  if (u_ways == 0 || u_eye.z < p.z + 1.0) return;
  vec2 g = u_eye.xy + (p.xy - u_eye.xy) * u_eye.z / (u_eye.z - p.z);
  float d = 1e6;
  for (int i = 0; i < u_ways; i++) {
    vec2 a = u_way[i], b = u_way[min(i + 1, u_ways - 1)] - a, q = g - a;
    float t = clamp(dot(q, b) / max(dot(b, b), 1e-4), 0.0, 1.0);
    d = min(d, length(q - b * t));
  }
  if (smoothstep(u_clear, u_clear * 2.2, d) + 0.16 < bayer(gl_FragCoord.xy)) discard;
}
vec3 haze(vec3 c, vec3 p) { return mix(c, vec3(0.90, 0.93, 0.93), 0.6 * smoothstep(250.0, 1500.0, distance(p, u_eye))); }
`;
const VERTEX = `#version 300 es
layout(location=0) in vec3 a_pos; layout(location=1) in vec4 a_normal; layout(location=2) in vec2 a_uv; layout(location=3) in vec4 a_color;
uniform mat4 u_matrix;
out vec3 v_pos; out vec3 v_normal; out vec2 v_uv; out vec4 v_color; flat out int v_kind;
void main() { v_pos = a_pos; v_normal = a_normal.xyz; v_uv = a_uv; v_color = a_color; v_kind = int(a_normal.w * 127.0 + 0.5); gl_Position = u_matrix * vec4(a_pos, 1.0); }`;
const FRAGMENT = `${COMMON}
in vec3 v_pos; in vec3 v_normal; in vec2 v_uv; in vec4 v_color; flat in int v_kind;
uniform sampler2D u_photo; uniform vec4 u_place; uniform float u_photos; out vec4 o_color;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float pane(vec2 c, vec2 lo, vec2 hi, vec2 w) { vec2 a = smoothstep(lo - w, lo + w, c) * (1.0 - smoothstep(hi - w, hi + w, c)); return a.x * a.y; }
void main() {
  peek(v_pos);
  vec3 n = normalize(v_normal);
  vec3 base = v_color.rgb;
  float seed = floor(v_color.a * 255.0 + 0.5);
  float gloss = 0.0;
  if (v_kind == 0) {
    vec2 p = v_pos.xy * u_place.xy + u_place.zw;
    if (u_photos > 0.5 && v_uv.x < 0.5 && all(greaterThan(p, vec2(0.002))) && all(lessThan(p, vec2(0.998)))) base = texture(u_photo, p).rgb * 1.08;
    else if (v_uv.x < 0.5) base *= 0.95 + 0.05 * hash(floor(v_pos.xy * 0.7));
  } else if (v_kind != 2) {
    vec2 w = max(fwidth(v_uv), vec2(1e-4)) * 0.75;
    vec2 c = fract(v_uv), id = floor(v_uv);
    float near = 1.0 - smoothstep(0.3, 0.8, max(w.x, w.y));
    vec2 lo = vec2(0.27, 0.26), hi = vec2(0.73, 0.80);
    if (v_kind == 3) { lo = vec2(0.05, 0.10); hi = vec2(0.95, 0.96); }
    else if (v_kind == 4) { lo = vec2(0.06, 0.32); hi = vec2(0.94, 0.82); }
    else if (mod(seed, 4.0) == 1.0) { lo = vec2(0.34, 0.12); hi = vec2(0.66, 0.84); }
    else if (mod(seed, 4.0) == 2.0) { lo = vec2(0.18, 0.32); hi = vec2(0.82, 0.78); }
    bool shop = v_kind == 5 && v_uv.y < 1.0;
    if (shop) { lo = vec2(0.05, 0.04); hi = vec2(0.95, 0.74); }
    float glass = pane(c, lo, hi, w), frame = pane(c, lo - 0.045, hi + 0.045, w);
    float bar = v_kind == 3 || shop ? 0.0 : 1.0 - smoothstep(0.012, 0.012 + w.x, abs(c.x - 0.5) - 0.006);
    float h = hash(id + seed);
    vec3 sky = mix(vec3(0.21, 0.27, 0.32), vec3(0.58, 0.70, 0.78), clamp(0.25 + 0.55 * (c.y - lo.y) / (hi.y - lo.y) * h + 0.25 * clamp(v_pos.z / 60.0, 0.0, 1.0), 0.0, 1.0));
    if (h > 0.82 && v_kind != 3) sky = mix(sky, vec3(0.86, 0.82, 0.72), 0.55);
    vec3 trim = min(base * 1.13, vec3(0.97));
    // Garis lantai, dan tanda toko di atas kaca lantai dasar.
    vec3 wall = base * (1.0 - 0.10 * (1.0 - smoothstep(0.02, 0.05 + w.y, c.y)) * near);
    if (shop && c.y > 0.78) wall = mix(base, vec3(hash(vec2(seed, 1.0)), hash(vec2(seed, 2.0)), hash(vec2(seed, 3.0))) * 0.5 + 0.2, 0.55);
    vec3 full = mix(mix(wall, trim, frame), mix(sky, trim, bar * 0.8), glass);
    float share = (hi.x - lo.x) * (hi.y - lo.y);
    base = mix(mix(base, vec3(0.36, 0.43, 0.48), share * 0.75), full, near);
    gloss = glass * near;
  }
  float sun = max(dot(n, vec3(-0.45, -0.55, 0.704)), 0.0);
  float light = 0.60 + 0.17 * max(n.z, 0.0) + 0.36 * sun;
  if (u_photos > 0.5 && v_kind == 0 && v_uv.x < 0.5) light = 0.86 + 0.14 * sun;
  light *= mix(0.80, 1.0, smoothstep(0.0, 5.0, v_pos.z + (v_kind == 0 ? 5.0 : 0.0)));
  vec3 eye = normalize(u_eye - v_pos);
  light += gloss * 0.35 * pow(1.0 - abs(dot(eye, n)), 3.0);
  o_color = vec4(haze(base * light, v_pos), 1.0);
}`;
const PHOTO_VERTEX = `#version 300 es
layout(location=0) in vec3 a_pos; layout(location=1) in vec4 a_normal; layout(location=2) in vec2 a_uv;
uniform mat4 u_matrix; out vec3 v_pos; out vec3 v_normal; out vec2 v_uv;
void main() { v_pos = a_pos; v_normal = a_normal.xyz; v_uv = a_uv; gl_Position = u_matrix * vec4(a_pos, 1.0); }`;
const PHOTO_FRAGMENT = `${COMMON}
in vec3 v_pos; in vec3 v_normal; in vec2 v_uv; uniform sampler2D u_photo; out vec4 o_color;
void main() { peek(v_pos); float sun = max(dot(normalize(v_normal), vec3(-0.45, -0.55, 0.704)), 0.0); o_color = vec4(haze(pow(texture(u_photo, v_uv).rgb, vec3(0.88)) * (0.96 + 0.18 * sun), v_pos), 1.0); }`;
/** Bayangan: gedung dipipihkan ke tanah searah matahari. Kedalamannya dihitung dari bidang tanah, jadi yang bertumpuk tidak makin gelap. */
const SHADE_VERTEX = `#version 300 es
layout(location=0) in vec3 a_pos; uniform mat4 u_matrix;
void main() { gl_Position = u_matrix * vec4(a_pos.xy + vec2(0.45, 0.55) / 0.704 * 0.8 * a_pos.z, 0.0, 1.0); }`;
const SHADE_FRAGMENT = `#version 300 es
precision highp float; uniform vec3 u_ground; out vec4 o_color;
void main() { gl_FragDepth = clamp(dot(vec3(gl_FragCoord.xy, 1.0), u_ground), 0.0, 1.0); o_color = vec4(0.0, 0.02, 0.05, 0.24); }`;

const times = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};
/** Penyelesaian tiga persamaan. rows: tiga baris [a, b, c, hasil]. */
function solve(rows: number[][]) {
  const m = rows.map((r) => [...r]);
  for (let i = 0; i < 3; i++) {
    const p = [0, 1, 2].slice(i).reduce((a, b) => (Math.abs(m[b][i]) > Math.abs(m[a][i]) ? b : a), i);
    [m[i], m[p]] = [m[p], m[i]];
    for (let j = 0; j < 3; j++) {
      if (j === i || !m[i][i]) continue;
      const k = m[j][i] / m[i][i];
      for (let c = i; c < 4; c++) m[j][c] -= k * m[i][c];
    }
  }
  return m.map((r, i) => r[3] / r[i]);
}

type Program = { program: WebGLProgram; at: (name: string) => WebGLUniformLocation | null };
type Mesh = { vao: WebGLVertexArrayObject; buffers: WebGLBuffer[] };
type Loaded = Mesh & { origin: Origin; parts: { first: number; count: number; texture: WebGLTexture }[]; cells: Set<number> };

/** Gedung sesuai denah, tinggi, dan bentuk atap aslinya, digambar bersama petanya. */
export class CityLayer implements CustomLayerInterface {
  readonly id = "kota";
  readonly type = "custom" as const;
  readonly renderingMode = "3d" as const;
  /** Titik-titik rute di depan pengguna yang harus tetap terlihat. */
  way: Point[] = [];
  shadows = true;
  /** Selebar apa bukaannya di sekitar rute, dalam meter. */
  gap = 3.5;
  private gl: Gl | null = null;
  private map: MlMap | null = null;
  private programs: Record<"main" | "photo" | "shade", Program> | null = null;
  private city: (Mesh & { origin: Origin; count: number; index: WebGLBuffer; starts: Uint32Array; spots: Float32Array }) | null = null;
  private roof: { texture: WebGLTexture; place: number[] } | null = null;
  private models = new Map<string, Loaded>();

  constructor(private ml: typeof import("maplibre-gl")) {}

  onAdd(map: MlMap, context: WebGLRenderingContext | Gl) {
    const gl = (this.gl = context as Gl);
    this.map = map;
    const make = (vertex: string, fragment: string): Program => {
      const program = gl.createProgram()!;
      for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, source);
        gl.compileShader(s);
        gl.attachShader(program, s);
        gl.deleteShader(s);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) console.error("Gedung 3D tidak bisa digambar", gl.getProgramInfoLog(program));
      const known = new Map<string, WebGLUniformLocation | null>();
      return { program, at: (name) => { if (!known.has(name)) known.set(name, gl.getUniformLocation(program, name)); return known.get(name)!; } };
    };
    this.programs = { main: make(VERTEX, FRAGMENT), photo: make(PHOTO_VERTEX, PHOTO_FRAGMENT), shade: make(SHADE_VERTEX, SHADE_FRAGMENT) };
  }

  onRemove() {
    this.clear();
    if (this.gl && this.programs) for (const p of Object.values(this.programs)) this.gl.deleteProgram(p.program);
    this.programs = this.gl = this.map = null;
  }

  private origin(at: Point): Origin {
    const c = this.ml.MercatorCoordinate.fromLngLat([at.lon, at.lat], 0);
    return { x: c.x, y: c.y, m: c.meterInMercatorCoordinateUnits(), ...at };
  }

  private mesh(data: ArrayBuffer, stride: number, color: boolean): Mesh {
    const gl = this.gl!;
    const vao = gl.createVertexArray()!;
    const buffer = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const attr: [number, number, boolean, number][] = [[3, gl.FLOAT, false, 0], [4, gl.BYTE, true, 12], [2, gl.FLOAT, false, 16]];
    if (color) attr.push([4, gl.UNSIGNED_BYTE, true, 24]);
    attr.forEach(([size, type, norm, at], i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, type, norm, stride, at);
    });
    return { vao, buffers: [buffer] };
  }

  /** Setelah mengubah sendiri keadaan kartu grafis, petanya harus diberi tahu. */
  private settle() {
    const gl = this.gl!;
    gl.bindVertexArray(null);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    (this.map as unknown as { painter?: { context: { setDirty(): void } } }).painter?.context.setDirty();
    this.map!.triggerRepaint();
  }

  private drop(m: Mesh) {
    this.gl!.deleteVertexArray(m.vao);
    m.buffers.forEach((b) => this.gl!.deleteBuffer(b));
  }

  /** aerial: tanahnya foto udara, yang sudah memuat bayangannya sendiri. */
  setCity(at: Point, city: City, aerial: boolean) {
    if (!this.gl) return;
    if (this.city) this.drop(this.city);
    const m = this.mesh(city.mesh, STRIDE, true);
    const index = this.gl.createBuffer()!;
    m.buffers.push(index);
    this.gl.bindBuffer(this.gl.ELEMENT_ARRAY_BUFFER, index);
    this.extra = city.count;
    this.shaded = aerial;
    this.city = { ...m, origin: this.origin(at), count: 0, index, starts: city.starts, spots: city.spots };
    this.sift();
  }

  /** Gedung yang sudah punya foto dinding asli tidak digambar dua kali. */
  private sift() {
    const c = this.city;
    if (!c || !this.gl) return;
    const n = c.starts.length - 1;
    const total = c.starts[n];
    const shown: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      let hidden = false;
      for (const m of this.models.values()) {
        const x = c.spots[i * 2] + (c.origin.x - m.origin.x) / m.origin.m;
        const y = c.spots[i * 2 + 1] - (c.origin.y - m.origin.y) / m.origin.m;
        if (m.cells.has(cell(x, y))) { hidden = true; break; }
      }
      if (!hidden) shown.push([c.starts[i], c.starts[i + 1]]);
    }
    shown.push([total, this.extra]);
    const index = new Uint32Array(shown.reduce((s, [a, b]) => s + b - a, 0));
    let k = 0;
    for (const [a, b] of shown) for (let i = a; i < b; i++) index[k++] = i;
    c.count = index.length;
    this.gl.bindVertexArray(c.vao);
    this.gl.bindBuffer(this.gl.ELEMENT_ARRAY_BUFFER, c.index);
    this.gl.bufferData(this.gl.ELEMENT_ARRAY_BUFFER, index, this.gl.STATIC_DRAW);
    this.settle();
  }
  private shaded = false;
  /** Titik terakhir, termasuk pohon dan benda jalan. */
  extra = 0;

  setPhoto(photo: Photo | null) {
    const gl = this.gl;
    if (!gl) return;
    if (this.roof) gl.deleteTexture(this.roof.texture);
    this.roof = null;
    if (!photo) return;
    const texture = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(photo.side)) + 1, gl.RGBA8, photo.side, photo.side);
    for (const t of photo.tiles) {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, t.x, t.y, gl.RGBA, gl.UNSIGNED_BYTE, t.image);
      t.image.close();
    }
    this.smooth();
    this.roof = { texture, place: [photo.scale, -photo.scale, photo.dx, photo.dy] };
    this.settle();
  }

  private smooth() {
    const gl = this.gl!;
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
    if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  }

  get modelUrls() {
    return [...this.models.keys()];
  }

  addModel(at: Point, model: Model) {
    const gl = this.gl;
    if (!gl || this.models.has(model.url)) return;
    const m = this.mesh(model.mesh, 24, false);
    const index = gl.createBuffer()!;
    m.buffers.push(index);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, model.index, gl.STATIC_DRAW);
    gl.activeTexture(gl.TEXTURE0);
    const parts = model.parts.map((p) => {
      const texture = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, p.image);
      p.image.close();
      this.smooth();
      return { first: p.first, count: p.count, texture };
    });
    this.models.set(model.url, { ...m, origin: this.origin(at), parts, cells: new Set(model.cells) });
    this.settle();
    this.sift();
  }

  /** Membuang gedung berfoto yang asalnya sudah jauh, supaya memori HP tidak penuh. */
  trim(at: Point, far: number) {
    const o = this.origin(at);
    let gone = false;
    for (const [url, m] of this.models) {
      if (Math.hypot(m.origin.x - o.x, m.origin.y - o.y) / o.m < far) continue;
      this.drop(m);
      m.parts.forEach((p) => this.gl?.deleteTexture(p.texture));
      this.models.delete(url);
      gone = true;
    }
    if (gone) this.sift();
  }

  clear() {
    if (!this.gl) return;
    if (this.city) this.drop(this.city);
    this.city = null;
    for (const m of this.models.values()) {
      this.drop(m);
      m.parts.forEach((p) => this.gl!.deleteTexture(p.texture));
    }
    this.models.clear();
    this.setPhoto(null);
  }

  render: CustomLayerInterface["render"] = (context, { defaultProjectionData }) => {
    const gl = context as Gl;
    if (!this.programs || (!this.city && !this.models.size)) return;
    const main = defaultProjectionData.mainMatrix as ArrayLike<number>;
    const frame = (o: Origin) => {
      const m = times(main, [o.m, 0, 0, 0, 0, -o.m, 0, 0, 0, 0, o.m, 0, o.x, o.y, 0, 1]);
      // Letak kamera: titik yang x, y, dan w layarnya nol.
      const eye = solve([0, 1, 3].map((r) => [m[r], m[4 + r], m[8 + r], -m[12 + r]]));
      const way = new Float32Array(18);
      this.way.slice(0, 9).forEach((p, i) => {
        const c = this.ml.MercatorCoordinate.fromLngLat([p.lon, p.lat], 0);
        way.set([(c.x - o.x) / o.m, (o.y - c.y) / o.m], i * 2);
      });
      const c = this.map!.getCenter();
      const at = this.ml.MercatorCoordinate.fromLngLat(c, 0);
      return { m, eye, way, focus: [(at.x - o.x) / o.m, (o.y - at.y) / o.m] };
    };
    const use = (p: Program, f: ReturnType<typeof frame>) => {
      gl.useProgram(p.program);
      gl.uniformMatrix4fv(p.at("u_matrix"), false, new Float32Array(f.m));
      gl.uniform3f(p.at("u_eye"), f.eye[0], f.eye[1], f.eye[2]);
      gl.uniform2fv(p.at("u_way[0]"), f.way);
      gl.uniform1i(p.at("u_ways"), Math.min(9, this.way.length));
      gl.uniform2f(p.at("u_focus"), f.focus[0], f.focus[1]);
      gl.uniform1f(p.at("u_clear"), this.gap);
      gl.uniform1i(p.at("u_photo"), 0);
    };
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.STENCIL_TEST);
    gl.enable(gl.DEPTH_TEST);
    gl.depthRange(0, 1);
    gl.depthMask(true);
    gl.activeTexture(gl.TEXTURE0);
    const city = this.city;
    if (city) {
      const f = frame(city.origin);
      gl.bindVertexArray(city.vao);
      if (this.shadows && !this.shaded && f.eye[2] > 5) {
        const { m } = f;
        const { drawingBufferWidth: w, drawingBufferHeight: h } = gl;
        const [a, b, c] = solve([0, 4, 12].map((k) => [m[k], m[k + 1], m[k + 3], m[k + 2]]));
        const p = this.programs.shade;
        gl.useProgram(p.program);
        gl.uniformMatrix4fv(p.at("u_matrix"), false, new Float32Array(m));
        gl.uniform3f(p.at("u_ground"), a / w, b / h, (c - a - b) / 2 + 0.5);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthFunc(gl.LESS);
        gl.drawElements(gl.TRIANGLES, city.count, gl.UNSIGNED_INT, 0);
      }
      gl.disable(gl.BLEND);
      gl.depthFunc(gl.LEQUAL);
      const p = this.programs.main;
      use(p, f);
      gl.uniform1f(p.at("u_photos"), this.roof ? 1 : 0);
      if (this.roof) {
        gl.bindTexture(gl.TEXTURE_2D, this.roof.texture);
        gl.uniform4fv(p.at("u_place"), this.roof.place);
      }
      gl.drawElements(gl.TRIANGLES, city.count, gl.UNSIGNED_INT, 0);
    }
    gl.disable(gl.BLEND);
    gl.depthFunc(gl.LEQUAL);
    for (const m of this.models.values()) {
      use(this.programs.photo, frame(m.origin));
      gl.bindVertexArray(m.vao);
      for (const p of m.parts) {
        gl.bindTexture(gl.TEXTURE_2D, p.texture);
        gl.drawElements(gl.TRIANGLES, p.count, gl.UNSIGNED_INT, p.first * 4);
      }
    }
    gl.bindVertexArray(null);
  };
}
