import { distance } from "./geo";
import type { Sensors } from "./sensors";
import type { Point } from "./types";
import { bearing, headingAt, move, pointAt, progress, turnBy, type Track } from "./walk";

/** accuracy: radius ketidakpastian GPS dalam meter. speed dan course sering kosong. time: milidetik sejak 1970. */
export type Fix = Point & { accuracy: number; speed: number | null; course: number | null; time: number };

export type Pose = { at: Point; heading: number; /** meter per detik */ speed: number; accuracy: number };

/** Sejauh ini dari rute, tokoh berjalan bebas dan tidak lagi ditempelkan ke rute. */
const LEAVE = 25;

/**
 * Posisi pejalan kaki di antara dua titik GPS. GPS hanya datang sekitar sekali per detik dan
 * melompat beberapa meter, jadi tokohnya digerakkan oleh langkah kaki, lalu GPS mengoreksinya
 * sedikit demi sedikit. Semakin tidak pasti titik GPS-nya, semakin kecil koreksinya.
 */
export class Motion {
  along = 0;
  private track: Track;
  private speed = 0;
  /** Koreksi GPS yang belum dijalankan, dalam meter. */
  private debt = 0;
  /** Ketidakpastian posisi, dalam meter kuadrat. */
  private doubt = 100;
  private free: Point | null = null;
  private last = 0;
  private fixed: { f: Fix; along: number; seen: number } | null = null;
  private gps = 0;
  /** Titik GPS beberapa detik terakhir di sepanjang rute, untuk menaksir kecepatan. */
  private trail: { t: number; along: number }[] = [];
  private stride = 0.7;
  private mark: { along: number; steps: number } | null = null;
  private facing = 0;

  /** demo: kecepatan pratinjau dalam meter per detik, tanpa GPS dan sensor. */
  constructor(track: Track, private sensors: Sensors | null, private demo = 0) {
    this.track = track;
    this.facing = headingAt(track, 0);
  }

  /** Rute baru setelah keluar jalur. */
  reroute(track: Track) {
    this.track = track;
    const f = this.fixed?.f;
    const p = f ? progress(track, f, 0) : { along: 0, off: 0 };
    this.along = p.along;
    this.debt = 0;
    this.doubt = 50;
    this.mark = null;
    this.trail = [];
    if (this.fixed) this.fixed.along = p.along;
    if (p.off < LEAVE) this.free = null;
  }

  get ended() {
    return this.along >= this.track.total;
  }

  fix(f: Fix): { off: number; left: number } {
    const now = performance.now();
    const guess = this.along + this.debt;
    const p = progress(this.track, f, guess);
    const before = this.fixed;
    const gone = before ? Math.min(30, (now - before.seen) / 1000) : 1;
    this.fixed = { f, along: p.along, seen: now };
    if (f.speed !== null && f.speed >= 0) this.gps = f.speed;
    else this.gps = this.slope(f, p.along);
    const counting = this.sensors?.pace(now) != null && this.sensors.steppedWithin(10_000, now);

    if (p.off > Math.max(LEAVE, f.accuracy)) {
      const at = this.free ?? this.pose().at;
      const far = distance(at, f) > 60;
      this.free = far ? f : { lat: at.lat + (f.lat - at.lat) * 0.5, lon: at.lon + (f.lon - at.lon) * 0.5 };
      this.mark = null;
      return { off: p.off, left: this.track.total - p.along };
    }

    const back = this.free !== null;
    this.free = null;
    // Titik GPS menggambarkan posisi sesaat yang lalu.
    const here = p.along + this.speed * Math.max(0, Math.min(2, (Date.now() - f.time) / 1000));
    // Tanpa penghitung langkah, taksiran sendiri lebih lemah, jadi GPS lebih dipercaya.
    this.doubt += (counting ? 0.5 : 4) * gone + (0.25 * this.speed * gone) ** 2;
    const noise = Math.max(3, f.accuracy * 0.6) ** 2;
    const trust = this.doubt / (this.doubt + noise);
    this.doubt *= 1 - trust;
    if (back || Math.abs(here - guess) > 60) {
      this.along = Math.max(0, Math.min(this.track.total, p.along));
      this.debt = 0;
    } else this.debt += trust * (here - guess);
    this.learn(p.along, f.accuracy);
    return { off: p.off, left: this.track.total - (this.along + this.debt) };
  }

  /** Kecepatan dari kemiringan garis lurus terbaik lewat titik-titik terakhir. Dua titik saja terlalu bergoyang. */
  private slope(f: Fix, along: number) {
    this.trail = [...this.trail.filter((x) => f.time - x.t < 7000), { t: f.time, along }];
    const n = this.trail.length;
    if (n < 3) return this.gps;
    const mt = this.trail.reduce((s, x) => s + x.t, 0) / n;
    const ma = this.trail.reduce((s, x) => s + x.along, 0) / n;
    const top = this.trail.reduce((s, x) => s + (x.t - mt) * (x.along - ma), 0);
    const low = this.trail.reduce((s, x) => s + (x.t - mt) ** 2, 0);
    return low ? Math.max(0, (top / low) * 1000) : 0;
  }

  /** Menyesuaikan panjang langkah dengan orangnya, setiap 40 langkah. */
  private learn(along: number, accuracy: number) {
    const s = this.sensors;
    if (!s || accuracy > 15) return;
    if (!this.mark) this.mark = { along, steps: s.steps };
    const steps = s.steps - this.mark.steps;
    if (steps < 40) return;
    const one = (along - this.mark.along) / steps;
    if (one > 0.4 && one < 1) this.stride += (one - this.stride) * 0.4;
    this.mark = { along, steps: s.steps };
  }

  private want(now: number) {
    if (this.demo) return this.demo;
    const pace = this.sensors?.pace(now) ?? null;
    if (pace) return Math.min(3.5, pace * this.stride);
    // Baru saja berhenti melangkah: GPS terlambat menyadarinya, jadi percaya langkahnya.
    if (pace === 0 && this.sensors!.steppedWithin(10_000, now)) return 0;
    const fresh = this.fixed && now - this.fixed.seen < 5000;
    return fresh && this.gps > 0.5 ? Math.min(8, this.gps) : 0;
  }

  tick(now: number) {
    const dt = this.last ? Math.min(0.25, (now - this.last) / 1000) : 0;
    this.last = now;
    this.speed += (this.want(now) - this.speed) * (1 - Math.exp(-dt / (this.demo ? 0.5 : 0.22)));
    if (this.speed < 0.03) this.speed = 0;
    const go = this.speed * dt;

    const compass = this.demo ? null : (this.sensors?.heading ?? null);
    const ahead = headingAt(this.track, this.along);
    if (compass !== null) this.facing = compass;
    else if (!this.free) this.facing = ahead;
    else if (this.fixed?.f.course != null && this.gps > 0.5) this.facing = this.fixed.f.course;

    if (this.free) {
      const r = (this.facing * Math.PI) / 180;
      this.free = move(this.free, Math.sin(r) * go, Math.cos(r) * go);
      return;
    }
    // Menghadap ke belakang: langkahnya tidak menambah kemajuan, GPS yang memutuskan.
    const forward = compass === null || Math.abs(turnBy(ahead, compass)) < 110 ? go : 0;
    let pay = this.debt * (1 - Math.exp(-dt / 0.7));
    // Kelebihan sedikit dibayar dengan melambat, supaya tokohnya tidak berjalan mundur.
    if (pay < 0 && this.debt > -12) pay = Math.max(pay, -forward * 0.7);
    this.debt -= pay;
    this.along = Math.max(0, Math.min(this.track.total, this.along + forward + pay));
  }

  pose(): Pose {
    return { at: this.free ?? pointAt(this.track, this.along).at, heading: this.facing, speed: this.speed, accuracy: this.fixed?.f.accuracy ?? 0 };
  }
}

/** Pose saat tidak memandu: berdiri di titik awal, menghadap tempat yang dipilih. */
export const standing = (at: Point, look: Point | null, accuracy: number): Pose => ({ at, heading: look ? bearing(at, look) : 0, speed: 0, accuracy });
