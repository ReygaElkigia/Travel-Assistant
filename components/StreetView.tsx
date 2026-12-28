"use client";

import { ArrowUpIcon, ArrowSquareOutIcon, MapTrifoldIcon } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { loadImage, Pano } from "@/lib/pano";
import type { Pose } from "@/lib/motion";
import { bestShot, creditOf, shotsNear, type Credit, type Shot } from "@/lib/street";
import type { Point } from "@/lib/types";
import { move, turnBy } from "@/lib/walk";

/** Ke mana pengguna menoleh, dalam derajat dari arah badannya. Dibaca peta dan foto di setiap gambar. */
export type Look = { yaw: number; tilt: number };
/** Sudut pandang tegak, sama untuk peta 3D dan foto supaya pergantiannya tidak terasa melompat. */
export const STREET_FOV = 62;

type Props = {
  pose: () => Pose;
  look: Look;
  /** Arah rute di posisi sekarang. null: tidak sedang memandu. */
  ahead: number | null;
  /** Melangkah ke arah pandangan. null saat memandu, karena posisinya mengikuti pengguna. */
  onStep: ((view: number) => void) | null;
  onClose: () => void;
};
type Seen = { shot: Shot; image: HTMLImageElement };

const month = (d: string) => (d ? new Date(d.slice(0, 10)).toLocaleDateString("id-ID", { month: "short", year: "numeric", timeZone: "UTC" }) : "");
const google = (p: Point, view: number, tilt: number) =>
  `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${p.lat.toFixed(6)},${p.lon.toFixed(6)}&heading=${Math.round((turnBy(0, view)))}&pitch=${Math.round(tilt)}&fov=80`;

export function StreetView({ pose, look, ahead, onStep, onClose }: Props) {
  const flat = useRef<HTMLDivElement>(null);
  const round = useRef<HTMLDivElement>(null);
  const arrow = useRef<HTMLDivElement>(null);
  const pano = useRef<Pano | null>(null);
  const [seen, setSeen] = useState<Seen | null>(null);
  const [credit, setCredit] = useState<Credit | null>(null);
  const [photos, setPhotos] = useState(true);
  const [turned, setTurned] = useState(false);
  const showing = photos ? seen : null;
  const live = useRef({ showing, ahead });
  live.current = { showing, ahead };

  useEffect(() => {
    // Kanvasnya dibuat baru setiap kali: konteks grafis yang sudah ditutup tidak bisa dipakai lagi.
    const canvas = document.createElement("canvas");
    round.current!.append(canvas);
    try {
      pano.current = new Pano(canvas);
    } catch {
      // Tanpa WebGL2, hanya foto biasa yang dipakai.
    }
    const lose = () => {
      pano.current = null;
      setSeen((s) => (s?.shot.round ? null : s));
    };
    canvas.addEventListener("webglcontextlost", lose);
    return () => {
      canvas.removeEventListener("webglcontextlost", lose);
      pano.current?.close();
      pano.current = null;
      canvas.remove();
    };
  }, []);

  // Memilih foto yang cocok dengan posisi dan arah pandang, dan menyiapkan foto berikutnya.
  useEffect(() => {
    if (!photos) return;
    const all = new Map<string, Shot>();
    const bad = new Set<string>();
    const images = new Map<string, Promise<HTMLImageElement>>();
    let wanted: string | null = null;
    let over = false;
    let asked: Point | null = null;
    const image = (s: Shot) => {
      let job = images.get(s.id);
      if (!job) {
        job = loadImage(s.src);
        images.set(s.id, job);
        job.catch(() => bad.add(s.id));
        if (images.size > 14) images.delete(images.keys().next().value!);
      }
      return job;
    };
    const add = (list: Shot[]) => { if (!over) list.forEach((s) => all.set(s.id, s)); };
    const choose = () => {
      const p = pose();
      const view = p.heading + look.yaw;
      if (!asked || Math.abs(asked.lat - p.at.lat) + Math.abs(asked.lon - p.at.lon) > 0.0004) {
        asked = p.at;
        shotsNear(p.at, add);
      }
      const usable = [...all.values()].filter((s) => !bad.has(s.id) && (!s.round || pano.current));
      const best = bestShot(usable, p.at, view, wanted ?? undefined);
      if ((best?.id ?? null) !== wanted) {
        wanted = best?.id ?? null;
        if (!best) setSeen(null);
        else image(best).then((i) => { if (!over && wanted === best.id) setSeen({ shot: best, image: i }); }, () => { if (wanted === best.id) wanted = null; });
      }
      if (p.speed < 0.3) return;
      const r = (p.heading * Math.PI) / 180;
      const next = bestShot(usable, move(p.at, Math.sin(r) * p.speed * 2.5, Math.cos(r) * p.speed * 2.5), view);
      if (next) void image(next).catch(() => {});
    };
    choose();
    const timer = setInterval(choose, 250);
    return () => {
      over = true;
      clearInterval(timer);
    };
  }, [pose, look, photos]);

  // Nama pemotret, lisensi, dan potongan tajam baru diambil kalau fotonya dilihat cukup lama.
  useEffect(() => {
    setCredit(null);
    if (!seen) return;
    const { shot, image } = seen;
    if (shot.round) pano.current?.show(image, shot.heading);
    const ac = new AbortController();
    let tiles: Credit["tiles"];
    const sharpen = () => { if (tiles) void pano.current?.sharpen(image, tiles, pose().heading + look.yaw, ac.signal); };
    const wait = setTimeout(() => creditOf(shot, ac.signal).then((c) => {
      setCredit(c);
      tiles = c.tiles;
      sharpen();
    }, () => {}), 700);
    const timer = setInterval(sharpen, 1000);
    return () => {
      ac.abort();
      clearTimeout(wait);
      clearInterval(timer);
    };
  }, [seen, pose, look]);

  useEffect(() => {
    let heading = pose().heading;
    let frame = requestAnimationFrame(function tick() {
      frame = requestAnimationFrame(tick);
      const p = pose();
      heading += turnBy(heading, p.heading) * 0.12;
      const view = heading + look.yaw;
      const { showing: s, ahead: to } = live.current;
      if (s?.shot.round) pano.current?.draw(view, look.tilt, STREET_FOV);
      else if (s && flat.current) {
        const x = 50 + Math.max(-1, Math.min(1, turnBy(s.shot.heading, view) / 38)) * 50;
        const y = 50 - Math.max(-1, Math.min(1, look.tilt / 30)) * 50;
        flat.current.style.setProperty("--at", `${x.toFixed(1)}% ${y.toFixed(1)}%`);
      }
      if (arrow.current && to !== null) arrow.current.style.setProperty("--turn", `${turnBy(view, to).toFixed(1)}deg`);
    });
    return () => cancelAnimationFrame(frame);
  }, [pose, look]);

  const aim = (yaw: number, tilt: number) => {
    look.yaw = turnBy(0, yaw);
    look.tilt = Math.max(-35, Math.min(45, tilt));
    setTurned(Math.abs(look.yaw) > 4 || Math.abs(look.tilt) > 4);
  };
  const grab = useRef<{ x: number; y: number; yaw: number; tilt: number } | null>(null);
  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    grab.current = { x: e.clientX, y: e.clientY, ...look };
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = grab.current;
    if (!g || !e.isPrimary) return;
    const per = STREET_FOV / e.currentTarget.clientHeight;
    aim(g.yaw - (e.clientX - g.x) * per, g.tilt + (e.clientY - g.y) * per);
  };
  const onKey = (e: React.KeyboardEvent) => {
    const by = { ArrowLeft: [-15, 0], ArrowRight: [15, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] }[e.key];
    if (!by) return;
    e.preventDefault();
    aim(look.yaw + by[0], look.tilt + by[1]);
  };

  return (
    <div className="street">
      <div ref={round} className="street-round" data-on={showing?.shot.round || undefined} aria-hidden />
      <div ref={flat} className="street-flat" aria-hidden>
        {showing && !showing.shot.round && <img key={showing.shot.id} src={showing.shot.src} crossOrigin="anonymous" alt="" />}
      </div>
      <div className="street-hand" role="application" tabIndex={0} aria-label="Street view. Geser atau tekan tombol panah untuk menoleh." onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => { grab.current = null; }} onPointerCancel={() => { grab.current = null; }} onKeyDown={onKey} />
      {showing && ahead !== null && (
        <div ref={arrow} className="street-arrow" aria-hidden><svg viewBox="0 0 64 64"><path d="M32 6 58 40 45 47 32 30 19 47 6 40Z" /></svg></div>
      )}
      <div className="street-foot">
        <div className="street-go">
          <button className="btn btn-ink" onClick={onClose}><MapTrifoldIcon weight="fill" aria-hidden /> Peta 3D</button>
          {turned && <button className="btn" onClick={() => aim(0, 0)}>Ke depan</button>}
          {onStep && <button className="btn btn-sign" onClick={() => onStep(pose().heading + look.yaw)}><ArrowUpIcon weight="bold" aria-hidden /> Maju</button>}
        </div>
        <div className="street-bar">
          <p>
            {showing ? <>Foto asli{showing.shot.taken && `, ${month(showing.shot.taken)}`}. <a href={showing.shot.page} target="_blank" rel="noreferrer">{[credit?.by, showing.shot.from].filter(Boolean).join(", ")}</a>{credit?.license && ` (${credit.license})`}</>
              : photos ? "Gambar 3D. Belum ada foto jalan di titik ini." : "Gambar 3D."}
          </p>
          {(seen || !photos) && <button className="btn" onClick={() => { setPhotos(!photos); setSeen(null); }}>{photos ? "Lihat 3D" : "Lihat foto"}</button>}
          <a className="btn" target="_blank" rel="noreferrer" href={google(pose().at, pose().heading, 0)} onClick={(e) => { const p = pose(); e.currentTarget.href = google(p.at, p.heading + look.yaw, look.tilt); }}>
            Google<span className="sr"> Street View di titik ini</span> <ArrowSquareOutIcon weight="bold" aria-hidden />
          </a>
        </div>
      </div>
    </div>
  );
}
