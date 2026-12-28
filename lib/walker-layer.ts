import type { CustomLayerInterface, Map as MlMap } from "maplibre-gl";
import type { Point } from "./types";

type Mat = Float64Array;
type Part = { color: [number, number, number]; w: number; d: number; from: number; to: number; x?: number; y?: number; /** Sendi yang diayun: tinggi porosnya, dan arahnya. */ hinge?: number; swing?: number };

const DARK: Part["color"] = [0.114, 0.133, 0.149];
const YELLOW: Part["color"] = [1, 0.776, 0.102];
const ORANGE: Part["color"] = [0.94, 0.49, 0.07];
const BLUE: Part["color"] = [0.043, 0.341, 0.816];

/** Tokoh dari balok, seperti piktogram rambu. Ukurannya relatif terhadap tinggi badan. x ke kanan, y ke depan. */
const BODY: Part[] = [
  { color: DARK, w: 0.13, d: 0.14, x: -0.09, from: 0, to: 0.46, hinge: 0.46, swing: 1 },
  { color: DARK, w: 0.13, d: 0.14, x: 0.09, from: 0, to: 0.46, hinge: 0.46, swing: -1 },
  { color: DARK, w: 0.13, d: 0.1, x: -0.09, y: 0.1, from: 0, to: 0.06, hinge: 0.46, swing: 1 },
  { color: DARK, w: 0.13, d: 0.1, x: 0.09, y: 0.1, from: 0, to: 0.06, hinge: 0.46, swing: -1 },
  { color: YELLOW, w: 0.34, d: 0.2, from: 0.44, to: 0.78 },
  { color: DARK, w: 0.09, d: 0.12, x: -0.22, from: 0.42, to: 0.76, hinge: 0.76, swing: -0.9 },
  { color: DARK, w: 0.09, d: 0.12, x: 0.22, from: 0.42, to: 0.76, hinge: 0.76, swing: 0.9 },
  { color: ORANGE, w: 0.26, d: 0.12, y: -0.16, from: 0.48, to: 0.76 },
  { color: DARK, w: 0.2, d: 0.2, from: 0.81, to: 1.02 },
];

const VERTEX = `#version 300 es
in vec3 a_pos; in vec3 a_normal; uniform mat4 u_matrix; uniform vec3 u_light; out float v_shade;
void main() { v_shade = 0.72 + 0.34 * max(dot(a_normal, u_light), 0.0); gl_Position = u_matrix * vec4(a_pos, 1.0); }`;
const FRAGMENT = `#version 300 es
precision mediump float; in float v_shade; uniform vec4 u_color; out vec4 o_color;
void main() { o_color = vec4(u_color.rgb * v_shade * u_color.a, u_color.a); }`;

const times = (a: ArrayLike<number>, b: ArrayLike<number>): Mat => {
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};

/** Balok satuan (alas di z 0) dan lingkaran satuan, masing-masing titik dan arah permukaannya. */
function shapes() {
  const v: number[] = [];
  for (const [axis, side] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      const p = [0, 0, 0];
      p[axis] = side / 2;
      p[(axis + 1) % 3] = i / 2;
      p[(axis + 2) % 3] = j / 2;
      p[2] += 0.5;
      v.push(...p, ...[0, 1, 2].map((n) => (n === axis ? side : 0)));
    }
  }
  const cube = v.length / 6;
  for (let i = 0; i < 40; i++) {
    for (const [r, t] of [[0, 0], [1, i], [1, i + 1]]) v.push(r * Math.cos((t / 20) * Math.PI), r * Math.sin((t / 20) * Math.PI), 0, 0, 0, 1);
  }
  return { data: new Float32Array(v), cube, disc: 120 };
}

/**
 * Tokoh pejalan kaki yang digambar langsung oleh kartu grafis, satu gambar dengan petanya.
 * Lewat sumber data peta, gambarnya selalu tertinggal beberapa saat dari kamera.
 */
export class WalkerLayer implements CustomLayerInterface {
  readonly id = "tokoh";
  readonly type = "custom" as const;
  readonly renderingMode = "3d" as const;
  at: Point = { lat: 0, lon: 0 };
  heading = 0;
  /** Tinggi tokoh dan radius lingkaran ketelitian, dalam meter. */
  size = 3;
  ring = 0;
  /** Putaran ayunan kaki dalam radian, dan lebar ayunannya dari 0 sampai 1. */
  phase = 0;
  swing = 0;
  /** Di street view, tokohnya adalah pengguna sendiri. */
  hidden = false;
  private program: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private buffer: WebGLBuffer | null = null;
  private u: Record<"matrix" | "light" | "color", WebGLUniformLocation | null> = { matrix: null, light: null, color: null };
  private shape = shapes();

  constructor(private ml: typeof import("maplibre-gl")) {}

  onAdd(_: MlMap, context: WebGLRenderingContext | WebGL2RenderingContext) {
    const gl = context as WebGL2RenderingContext;
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source);
      gl.compileShader(s);
      gl.attachShader(program, s);
      gl.deleteShader(s);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return console.error("Tokoh 3D tidak bisa digambar", gl.getProgramInfoLog(program));
    this.program = program;
    this.u = { matrix: gl.getUniformLocation(program, "u_matrix"), light: gl.getUniformLocation(program, "u_light"), color: gl.getUniformLocation(program, "u_color") };
    this.vao = gl.createVertexArray();
    this.buffer = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.shape.data, gl.STATIC_DRAW);
    for (const [i, name] of ["a_pos", "a_normal"].entries()) {
      const loc = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 24, i * 12);
    }
    gl.bindVertexArray(null);
  }

  onRemove(_: MlMap, context: WebGLRenderingContext | WebGL2RenderingContext) {
    const gl = context as WebGL2RenderingContext;
    gl.deleteProgram(this.program);
    gl.deleteVertexArray(this.vao);
    gl.deleteBuffer(this.buffer);
    this.program = null;
  }

  render: CustomLayerInterface["render"] = (context, { defaultProjectionData }) => {
    const gl = context as WebGL2RenderingContext;
    if (!this.program || this.hidden) return;
    const spot = this.ml.MercatorCoordinate.fromLngLat([this.at.lon, this.at.lat], 0);
    const m = spot.meterInMercatorCoordinateUnits();
    const h = (this.heading * Math.PI) / 180;
    const [sin, cos] = [Math.sin(h), Math.cos(h)];
    // Sumbu y peta mengarah ke selatan.
    const place = (s: number) => times(defaultProjectionData.mainMatrix as ArrayLike<number>, [cos * s, sin * s, 0, 0, sin * s, -cos * s, 0, 0, 0, 0, s, 0, spot.x, spot.y, spot.z, 1]);

    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.STENCIL_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.DEPTH_TEST);
    gl.depthRange(0, 1);

    const draw = (matrix: Mat, color: number[], alpha: number, first: number, count: number) => {
      gl.uniformMatrix4fv(this.u.matrix, false, new Float32Array(matrix));
      gl.uniform4f(this.u.color, color[0], color[1], color[2], alpha);
      gl.drawArrays(gl.TRIANGLES, first, count);
    };

    gl.uniform3f(this.u.light, 0, 0, 0.82);
    gl.depthMask(false);
    gl.depthFunc(gl.ALWAYS);
    draw(place(this.ring * m), BLUE, 0.22, this.shape.cube, this.shape.disc);

    // Cahaya dari barat daya, diputar ke arah hadap tokoh.
    const [e, n] = [-0.45, -0.55];
    gl.uniform3f(this.u.light, e * cos - n * sin, e * sin + n * cos, 0.7);
    const root = place(this.size * m);
    const bob = Math.abs(Math.cos(this.phase)) * 0.025 * this.swing;
    const parts = BODY.map((p) => {
      const a = p.hinge ? Math.sin(this.phase) * 0.55 * this.swing * p.swing! : 0;
      const [s, c] = [Math.sin(a), Math.cos(a)];
      const z = p.from - (p.hinge ?? 0);
      const y = p.y ?? 0;
      // Balok diputar pada sendinya di sumbu kiri-kanan.
      return { p, matrix: times(root, [p.w, 0, 0, 0, 0, p.d * c, p.d * s, 0, 0, -(p.to - p.from) * s, (p.to - p.from) * c, 0, p.x ?? 0, y * c - z * s, (p.hinge ?? 0) + y * s + z * c + bob, 1]) };
    });
    // Bagian yang tertutup gedung tetap terlihat samar, supaya pengguna tidak kehilangan posisinya.
    gl.depthFunc(gl.GREATER);
    for (const { p, matrix } of parts) draw(matrix, p.color, 0.45, 0, this.shape.cube);
    gl.depthMask(true);
    gl.depthFunc(gl.LEQUAL);
    for (const { p, matrix } of parts) draw(matrix, p.color, 1, 0, this.shape.cube);
    gl.bindVertexArray(null);
  };
}
