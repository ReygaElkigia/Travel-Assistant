import { turnBy } from "./walk";

type Askable = { requestPermission?: () => Promise<PermissionState> };
type IosOrientation = DeviceOrientationEvent & { webkitCompassHeading?: number };

const RAD = Math.PI / 180;
/** Jarak antarlangkah manusia, dalam milidetik. Di luar ini dianggap guncangan. */
const STEP_MIN = 280;
const STEP_MAX = 1300;

/**
 * Arah hadap dan langkah kaki dari sensor ponsel. Dibaca langsung setiap gambar,
 * tidak lewat state React, supaya tokoh di peta bereaksi tanpa jeda.
 */
export class Sensors {
  /** Arah hadap dalam derajat dari utara. null: tidak ada kompas atau tidak diizinkan. */
  heading: number | null = null;
  /** Jumlah langkah sejak start. */
  steps = 0;
  private on = false;
  private turnedAt = 0;
  private movedAt = 0;
  private stepAt = 0;
  private gap = 550;
  private streak = 0;
  private base = 9.8;
  private wave = 9.8;
  private low = true;

  /** Harus dipanggil langsung dari ketukan: iPhone dan Chrome terbaru menampilkan permintaan izin. */
  start() {
    if (this.on) return;
    this.on = true;
    this.steps = this.streak = this.stepAt = this.movedAt = this.turnedAt = 0;
    const ask = (sensor: Askable | undefined, listen: () => void) => {
      if (!sensor?.requestPermission) return listen();
      sensor.requestPermission().then((r) => { if (r === "granted" && this.on) listen(); }, () => {});
    };
    ask(window.DeviceOrientationEvent as Askable | undefined, () => {
      window.addEventListener("deviceorientationabsolute", this.turn as EventListener);
      window.addEventListener("deviceorientation", this.turn);
    });
    ask(window.DeviceMotionEvent as Askable | undefined, () => window.addEventListener("devicemotion", this.move));
  }

  stop() {
    this.on = false;
    this.heading = null;
    window.removeEventListener("deviceorientationabsolute", this.turn as EventListener);
    window.removeEventListener("deviceorientation", this.turn);
    window.removeEventListener("devicemotion", this.move);
  }

  /** Langkah per detik saat ini, 0 kalau diam. null: sensor geraknya tidak ada. */
  pace(now: number): number | null {
    if (!this.movedAt || now - this.movedAt > 2000) return null;
    if (this.streak < 2 || now - this.stepAt > Math.max(800, this.gap * 1.7)) return 0;
    return 1000 / this.gap;
  }

  /** Langkah terakhir terdeteksi dalam waktu ini, jadi penghitung langkahnya bisa dipercaya. */
  steppedWithin(ms: number, now: number) {
    return this.steps > 0 && now - this.stepAt < ms;
  }

  private turn = (e: DeviceOrientationEvent) => {
    const o = e as IosOrientation;
    let h: number;
    if (typeof o.webkitCompassHeading === "number") h = o.webkitCompassHeading;
    else if (o.absolute && o.alpha !== null) {
      // Gabungan arah sisi atas dan punggung ponsel, jadi benar saat ponsel dipegang datar maupun tegak.
      const a = o.alpha * RAD;
      const b = (o.beta ?? 0) * RAD;
      const g = (o.gamma ?? 0) * RAD;
      const east = -Math.cos(b) * Math.sin(a) - (Math.cos(g) * Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.sin(g));
      const north = Math.cos(b) * Math.cos(a) - (Math.sin(a) * Math.sin(g) - Math.cos(a) * Math.cos(g) * Math.sin(b));
      h = Math.atan2(east, north) / RAD + (screen.orientation?.angle ?? 0);
    } else return;
    const now = performance.now();
    if (this.heading === null) this.heading = (h + 360) % 360;
    else {
      // Getaran kecil diredam, putaran badan diikuti cepat.
      const d = turnBy(this.heading, h);
      const k = 1 - Math.exp((-Math.min(200, now - this.turnedAt) / 1000) * (1.5 + Math.abs(d) * 0.3));
      this.heading = (this.heading + d * k + 360) % 360;
    }
    this.turnedAt = now;
  };

  private move = (e: DeviceMotionEvent) => {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x === null || a.y === null || a.z === null) return;
    const now = performance.now();
    const force = Math.hypot(a.x, a.y, a.z);
    const dt = this.movedAt ? Math.min(100, now - this.movedAt) : 16;
    this.movedAt = now;
    this.base += (force - this.base) * (1 - Math.exp(-dt / 600));
    this.wave += (force - this.wave) * (1 - Math.exp(-dt / 40));
    const d = this.wave - this.base;
    if (d < -0.25) this.low = true;
    if (d < 0.8 || !this.low) return;
    const gap = now - this.stepAt;
    if (gap < STEP_MIN) return;
    this.low = false;
    this.stepAt = now;
    if (gap > STEP_MAX) {
      this.streak = 1;
      return;
    }
    // Satu guncangan belum tentu langkah. Mulai dihitung dari yang kedua.
    this.streak++;
    this.gap = this.streak === 2 ? gap : this.gap + (gap - this.gap) * 0.35;
    this.steps += this.streak === 2 ? 2 : 1;
  };
}
