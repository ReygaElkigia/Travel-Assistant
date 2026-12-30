import { isPhone } from "./light";
import type { Credit } from "./street";
import { turnBy } from "./walk";

const VERTEX = `#version 300 es
out vec2 v_at; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); v_at = p * 2.0 - 1.0; gl_Position = vec4(v_at, 0.0, 1.0); }`;
const FRAGMENT = `#version 300 es
precision highp float; in vec2 v_at; uniform vec2 u_size; uniform vec2 u_look; uniform sampler2D u_photo; out vec4 o_color;
void main() {
  vec3 d = normalize(vec3(v_at * u_size, 1.0));
  float c = cos(u_look.y), s = sin(u_look.y);
  d = vec3(d.x, d.y * c + d.z * s, d.z * c - d.y * s);
  float yaw = atan(d.x, d.z) + u_look.x;
  o_color = vec4(texture(u_photo, vec2(0.5 + yaw / 6.2831853, 0.5 - asin(clamp(d.y, -1.0, 1.0)) / 3.1415927)).rgb, 1.0);
}`;

const RAD = Math.PI / 180;
/** Lebar foto 360 di kartu grafis. Di HP lebih kecil: 4096 piksel memakai dua kali 33 MB. */
const WIDTH = isPhone() ? 3072 : 4096;

/** Foto 360 derajat yang dilihat dari tengahnya. */
export class Pano {
  private gl: WebGL2RenderingContext;
  private u: Record<"size" | "look" | "photo", WebGLUniformLocation | null>;
  private sheet: HTMLCanvasElement | null = null;
  private got = new Set<string>();
  private drawn = "";
  private dirty = true;
  heading = 0;

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", { antialias: false });
    if (!gl) throw new Error("WebGL2 tidak tersedia");
    this.gl = gl;
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source);
      gl.compileShader(s);
      gl.attachShader(program, s);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    this.u = { size: gl.getUniformLocation(program, "u_size"), look: gl.getUniformLocation(program, "u_look"), photo: gl.getUniformLocation(program, "u_photo") };
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  }

  private upload(from: HTMLImageElement | HTMLCanvasElement) {
    const { gl } = this;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, from);
    this.dirty = true;
  }

  show(image: HTMLImageElement, heading: number) {
    this.heading = heading;
    this.sheet = null;
    this.got.clear();
    this.upload(image);
  }

  /** Mengganti bagian foto yang sedang dilihat dengan potongan yang lebih tajam. */
  async sharpen(image: HTMLImageElement, t: NonNullable<Credit["tiles"]>, view: number, signal: AbortSignal) {
    const scale = WIDTH / t.width;
    const seen = (((0.5 + turnBy(this.heading, view) / 360) * t.width) / t.size + t.cols) % t.cols;
    const jobs: Promise<void>[] = [];
    for (let c = 0; c < t.cols; c++) {
      const away = Math.abs(c + 0.5 - seen);
      if ((Math.min(away, t.cols - away) * t.size * 360) / t.width > 60) continue;
      for (let r = 0; r < t.rows; r++) {
        // Langit dan tanah di bawah kaki tidak perlu tajam.
        if (Math.abs((r + 0.5) / t.rows - 0.5) > 0.3 || this.got.has(`${c}_${r}`)) continue;
        this.got.add(`${c}_${r}`);
        jobs.push(loadImage(t.url.replace("{TileCol}", String(c)).replace("{TileRow}", String(r))).then((part) => {
          if (signal.aborted) return;
          if (!this.sheet) {
            this.sheet = document.createElement("canvas");
            this.sheet.width = WIDTH;
            this.sheet.height = WIDTH / 2;
            this.sheet.getContext("2d")!.drawImage(image, 0, 0, WIDTH, WIDTH / 2);
          }
          this.sheet.getContext("2d")!.drawImage(part, c * t.size * scale, r * t.size * scale, part.width * scale, part.height * scale);
        }, () => { this.got.delete(`${c}_${r}`); }));
      }
    }
    await Promise.all(jobs);
    if (jobs.length && !signal.aborted && this.sheet) this.upload(this.sheet);
  }

  draw(view: number, tilt: number, fov: number) {
    const { gl, canvas } = this;
    const dpr = Math.min(devicePixelRatio, isPhone() ? 1.5 : 2);
    const w = Math.round(canvas.clientWidth * dpr);
    const h = Math.round(canvas.clientHeight * dpr);
    const key = `${w} ${h} ${view.toFixed(2)} ${tilt.toFixed(2)}`;
    if (!w || (key === this.drawn && !this.dirty)) return;
    this.drawn = key;
    this.dirty = false;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    const t = Math.tan((fov / 2) * RAD);
    gl.viewport(0, 0, w, h);
    gl.uniform2f(this.u.size, (t * w) / h, t);
    gl.uniform2f(this.u.look, (view - this.heading) * RAD, tilt * RAD);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  close() {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

export async function loadImage(src: string) {
  const i = new Image();
  i.crossOrigin = "anonymous";
  i.src = src;
  await i.decode();
  return i;
}
