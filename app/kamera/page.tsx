"use client";

import { ArrowCounterClockwiseIcon, CameraIcon, ImageIcon, SpeakerHighIcon, WarningIcon } from "@phosphor-icons/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTrip } from "@/components/trip";
import { isRtl, LANGS, langName } from "@/lib/countries";
import { MODELS, modelFor } from "@/lib/reader-models";
import { hasAi, readSign, speak, toPhoto, type Crop, type Photo } from "@/lib/translate";
import type { SignBlock, SignResult } from "@/lib/types";

type CameraState = "mati" | "meminta" | "nyala";

export default function KameraPage() {
  const { dest, country, lang } = useTrip();
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const job = useRef(0);
  const camJob = useRef(0);
  const [cam, setCam] = useState<CameraState>("mati");
  // Bahasa papan mengikuti tujuan, sampai pengguna memilih sendiri untuk tujuan itu.
  const auto = lang === "id" ? "en" : lang;
  const [picked, setPicked] = useState({ auto, lang: auto });
  const from = picked.auto === auto ? picked.lang : auto;
  const [to, setTo] = useState("id");
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [result, setResult] = useState<SignResult | null>(null);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [ai, setAi] = useState<boolean | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [shotWidth, setShotWidth] = useState(390);
  const shot = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const o = new ResizeObserver(() => setShotWidth(el.clientWidth));
    o.observe(el);
    return () => o.disconnect();
  }, []);

  const stop = useCallback(() => {
    camJob.current++;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setCam("mati");
  }, []);

  const start = useCallback(async () => {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Kamera langsung butuh alamat https. Anda tetap bisa mengambil foto lewat tombol Pilih foto.");
      return;
    }
    stop();
    const id = camJob.current;
    setCam("meminta");
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      const v = video.current;
      if (id !== camJob.current || !v) return s.getTracks().forEach((t) => t.stop());
      stream.current = s;
      // Panggilan telepon atau aplikasi lain bisa mengambil kamera di tengah jalan.
      s.getVideoTracks()[0].onended = () => { if (stream.current === s) stop(); };
      v.srcObject = s;
      // Sebagian browser menolak play() walau video tetap jalan lewat autoPlay.
      await v.play().catch(() => {});
      if (id === camJob.current) setCam("nyala");
    } catch (e) {
      if (id !== camJob.current) return;
      setCam("mati");
      setError(
        (e as Error).name === "NotAllowedError"
          ? "Izin kamera ditolak. Aktifkan kamera untuk situs ini di pengaturan browser, atau pilih foto."
          : "Kamera tidak ditemukan atau sedang dipakai aplikasi lain. Anda bisa memilih foto.",
      );
    }
  }, [stop]);

  useEffect(() => {
    void hasAi().then(setAi);
    navigator.permissions
      ?.query({ name: "camera" as PermissionName })
      .then((p) => { if (p.state === "granted") void start(); })
      .catch(() => {});
    return () => {
      job.current++;
      stop();
    };
  }, [start, stop]);

  // Ponsel mematikan kamera saat aplikasi ditinggal. Nyalakan lagi begitu pengguna kembali.
  const live = useRef(false);
  useEffect(() => {
    const onChange = () => {
      if (document.hidden) {
        live.current = stream.current !== null;
        stop();
      } else if (live.current) {
        live.current = false;
        void start();
      }
    };
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, [start, stop]);

  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);

  const read = async (p: Photo, source = from, target = to) => {
    const id = ++job.current;
    setPhoto(p);
    setResult(null);
    setError("");
    setActive(null);
    setShowOriginal(false);
    setProgress("Menyiapkan foto");
    try {
      const r = await readSign(p, source, target, dest ? `${dest.name}, ${country?.name ?? dest.cc}` : undefined, (l) => id === job.current && setProgress(l));
      if (id === job.current) setResult(r);
    } catch (e) {
      if (id === job.current) setError((e as Error).message);
    } finally {
      if (id === job.current) setProgress("");
    }
  };

  const shoot = async () => {
    const v = video.current!;
    if (!v.videoWidth) return setError("Kamera belum siap. Tunggu gambarnya muncul, lalu coba lagi.");
    try {
      const p = await toPhoto(v, visiblePart(v), ai === true);
      stop();
      void read(p);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const pick = async (file?: File) => {
    if (!file) return;
    try {
      const img = await openImage(file);
      const p = await toPhoto(img, { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight }, ai === true);
      stop();
      void read(p);
    } catch {
      setError("Berkas ini tidak bisa dibuka sebagai foto. Pilih JPG, PNG, atau WebP.");
    }
  };

  const again = () => {
    job.current++;
    setPhoto(null);
    setResult(null);
    setError("");
    setProgress("");
    void start();
  };

  const show = (i: number) => {
    setActive(i);
    document.getElementById(`baris-${i}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  const model = modelFor(from);
  const fileInput = (
    <input type="file" accept="image/*" className="sr" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
  );

  return (
    <div className="cam">
      <div className="cam-stage">
        <h1 className="sr">Terjemahkan tulisan lewat kamera</h1>
        <video ref={video} autoPlay playsInline muted data-on={(cam === "nyala" && !photo) || undefined} aria-hidden={cam !== "nyala" || !!photo} aria-label="Tampilan kamera" />
        {cam === "nyala" && !photo && <div className="cam-frame" aria-hidden />}
        {cam !== "nyala" && !photo && (
          <div className="cam-off">
            <CameraIcon weight="fill" aria-hidden />
            <p>Arahkan kamera ke papan, menu, atau label. Terjemahannya muncul di atas tulisan setelah foto diambil.</p>
            <button className="btn btn-sign" onClick={start} disabled={cam === "meminta"}>
              {cam === "meminta" ? "Menunggu izin kamera" : "Nyalakan kamera"}
            </button>
          </div>
        )}
        {photo && (
          <div className="shot" ref={shot} style={{ aspectRatio: `${photo.width} / ${photo.height}`, "--r": photo.width / photo.height } as React.CSSProperties}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.url} alt="Foto yang sedang diterjemahkan" />
            {!showOriginal && result?.blocks.map((b, i) => tooSmall(b, photo, shotWidth) ? (
              <button key={i} className="cam-no" data-on={active === i || undefined} data-unclear={b.unclear || undefined} style={{ left: `${b.box.x * 100}%`, top: `${(b.box.y + b.box.h / 2) * 100}%` }} onClick={() => show(i)} aria-label={`${i + 1}. ${b.translation}`}>
                {i + 1}
              </button>
            ) : (
              <button key={i} className="label" data-on={active === i || undefined} data-unclear={b.unclear || undefined} style={labelStyle(b, photo)} onClick={() => show(i)} title={b.original}>
                {b.translation}
              </button>
            ))}
            {progress && <div className="scan" aria-hidden />}
          </div>
        )}
      </div>

      <div className="cam-panel">
        <div className="langs">
          <label className="field">
            <span>Tulisan dalam bahasa</span>
            <select value={from} onChange={(e) => { setPicked({ auto, lang: e.target.value }); if (photo && !ai) void read(photo, e.target.value); }} disabled={ai === true}>
              {ai ? <option value={from}>Dikenali otomatis</option> : Object.keys(LANGS).map((l) => <option key={l} value={l}>{langName(l)}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Terjemahkan ke</span>
            <select value={to} onChange={(e) => { setTo(e.target.value); if (photo) void read(photo, from, e.target.value); }} disabled={!!progress}>
              {Object.keys(LANGS).map((l) => <option key={l} value={l}>{langName(l)}</option>)}
            </select>
          </label>
        </div>

        {photo ? (
          <div className="cam-actions">
            <button className="btn btn-ink" onClick={again}><ArrowCounterClockwiseIcon weight="bold" /> Foto lagi</button>
            {result && result.blocks.length > 0 && (
              <button className="btn" aria-pressed={showOriginal} onClick={() => setShowOriginal((v) => !v)}>
                {showOriginal ? "Lihat terjemahan" : "Lihat tulisan asli"}
              </button>
            )}
          </div>
        ) : (
          <div className="cam-actions cam-shoot">
            <label className="btn">{fileInput}<ImageIcon weight="fill" /> Pilih foto</label>
            <button className="shutter" onClick={shoot} disabled={cam !== "nyala"} aria-label="Ambil foto dan terjemahkan" />
          </div>
        )}

        <div aria-live="polite">
          {progress && <p className="progress">{progress}…</p>}
          {error && (
            <div className="notice notice-bad" role="alert">
              <p>{error}</p>
              {photo && <button className="btn" onClick={() => read(photo)}>Coba lagi</button>}
            </div>
          )}
          {result?.blocks.length === 0 && (
            <p className="notice">Tidak ada tulisan yang terbaca. Dekatkan kamera, pastikan tulisan terang dan lurus{ai ? "" : ", dan cek pilihan bahasanya"}.</p>
          )}
        </div>

        {result?.blocks.some((b) => b.unclear) && (
          <p className="notice notice-warn"><WarningIcon weight="fill" aria-hidden /> Ada tulisan yang tidak terbaca jelas. Foto lebih dekat, atau tanyakan artinya sebelum lanjut.</p>
        )}
        {result?.warning && (
          <div className="notice notice-warn">
            <WarningIcon weight="fill" aria-hidden />
            <div>
              <p>{result.warning}</p>
              {photo && result.blocks.some((b) => b.untranslated) && <button className="btn" onClick={() => read(photo)}>Coba lagi</button>}
            </div>
          </div>
        )}
        {result?.summary && <p className="summary">{result.summary}</p>}
        {result && result.blocks.length > 0 && (
          <ol className="lines">
            {result.blocks.map((b, i) => (
              <li key={i} id={`baris-${i}`} data-on={active === i || undefined}>
                <button className="line" onClick={() => { setActive(i); setShowOriginal(false); }}>
                  <strong><b className="line-no">{i + 1}</b> {b.unclear ? "Tidak terbaca jelas" : b.untranslated ? "Belum diterjemahkan" : b.translation}</strong>
                  <span lang={ai ? undefined : from} dir={isRtl(from) ? "rtl" : undefined}>{b.unclear ? `${b.original} (mungkin salah baca)` : b.original}</span>
                </button>
                <button className="icon-btn" onClick={() => speak(b.original, from)} aria-label={`Dengarkan ${b.original}`}><SpeakerHighIcon weight="fill" /></button>
              </li>
            ))}
          </ol>
        )}
        {ai === false && (
          <p className="fine">Mode gratis: cocok untuk papan dan menu yang jelas. Foto dibaca di perangkat Anda, dan teksnya dikirim ke MyMemory untuk diterjemahkan. Jangan andalkan untuk alergi atau obat.{model && ` Foto pertama mengunduh pembaca tulisan sekitar ${MODELS[model].mb} MB, jadi lebih baik lewat Wi-Fi.`}</p>
        )}
        {ai && <p className="fine">Foto dikirim ke Claude untuk dibaca. Untuk alergi dan obat, tetap pastikan ke petugas.</p>}
      </div>
    </div>
  );
}

/** Bagian video yang tampak di layar, supaya foto sama persis dengan yang dibidik. */
function visiblePart(v: HTMLVideoElement): Crop {
  const { videoWidth: vw, videoHeight: vh, clientWidth: cw, clientHeight: ch } = v;
  const k = Math.max(cw / vw, ch / vh);
  const w = Math.min(vw, cw / k);
  const h = Math.min(vh, ch / k);
  return { x: (vw - w) / 2, y: (vh - h) / 2, w, h };
}

function openImage(file: File): Promise<HTMLImageElement> {
  return new Promise((ok, no) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => ok(img);
    img.onerror = no;
    img.src = url;
    void img.decode?.().catch(() => {}).finally(() => setTimeout(() => URL.revokeObjectURL(url), 10_000));
  });
}

/** Ukuran huruf, dalam persen lebar foto, agar terjemahan muat di kotak tulisan aslinya. */
function fitSize(b: SignBlock, p: Photo) {
  const w = b.box.w * 100;
  const h = (b.box.h * 100 * p.height) / p.width;
  return Math.min(h * 0.8, Math.sqrt((w * h) / (b.translation.length * 0.62)));
}

const maxWidth = (b: SignBlock) => Math.max(b.box.w * 100, Math.min(60, (1 - b.box.x) * 100));

/** Label paling kecil berhuruf 11 px. Kalau tetap tidak muat, pakai nomor supaya label tidak bertumpuk. */
function tooSmall(b: SignBlock, p: Photo, width: number) {
  const rows = Math.ceil((b.translation.length * 6) / ((maxWidth(b) * width) / 100 - 6));
  return rows * 12.3 > (b.box.h * p.height * width) / p.width + 3;
}

function labelStyle(b: SignBlock, p: Photo): React.CSSProperties {
  const w = b.box.w * 100;
  const fit = fitSize(b, p);
  return {
    left: `${b.box.x * 100}%`,
    top: `${b.box.y * 100}%`,
    minWidth: `${w}%`,
    maxWidth: `${maxWidth(b)}%`,
    minHeight: `${b.box.h * 100}%`,
    fontSize: `max(11px, ${fit.toFixed(2)}cqw)`,
  };
}
