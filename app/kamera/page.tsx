"use client";

import { ArrowCounterClockwiseIcon, CameraIcon, ImageIcon, SpeakerHighIcon, WarningIcon } from "@phosphor-icons/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTrip } from "@/components/trip";
import { isRtl, LANGS, langName } from "@/lib/countries";
import { hasAi, readSign, speak, toPhoto, type Photo } from "@/lib/translate";
import type { SignBlock, SignResult } from "@/lib/types";

type CameraState = "mati" | "meminta" | "nyala";

export default function KameraPage() {
  const { dest, country, lang } = useTrip();
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const job = useRef(0);
  const [cam, setCam] = useState<CameraState>("mati");
  const [from, setFrom] = useState(lang === "id" ? "en" : lang);
  const [to, setTo] = useState("id");
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [result, setResult] = useState<SignResult | null>(null);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [ai, setAi] = useState<boolean | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);

  const stop = useCallback(() => {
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
    setCam("meminta");
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      stream.current = s;
      if (!video.current) return s.getTracks().forEach((t) => t.stop());
      video.current.srcObject = s;
      await video.current.play();
      setCam("nyala");
    } catch (e) {
      setCam("mati");
      setError(
        (e as Error).name === "NotAllowedError"
          ? "Izin kamera ditolak. Aktifkan kamera untuk situs ini di pengaturan browser, atau pilih foto."
          : "Kamera tidak ditemukan atau sedang dipakai aplikasi lain. Anda bisa memilih foto.",
      );
    }
  }, []);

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

  const read = async (p: Photo, source = from) => {
    const id = ++job.current;
    setPhoto(p);
    setResult(null);
    setError("");
    setActive(null);
    setShowOriginal(false);
    setProgress("Menyiapkan foto");
    try {
      const r = await readSign(p, source, to, dest ? `${dest.name}, ${country?.name ?? dest.cc}` : undefined, (l) => id === job.current && setProgress(l));
      if (id === job.current) setResult(r);
    } catch (e) {
      if (id === job.current) setError((e as Error).message);
    } finally {
      if (id === job.current) setProgress("");
    }
  };

  const shoot = () => {
    const v = video.current!;
    const p = toPhoto(v, v.videoWidth, v.videoHeight);
    stop();
    void read(p);
  };

  const pick = async (file?: File) => {
    if (!file) return;
    try {
      const bmp = await createImageBitmap(file);
      const p = toPhoto(bmp, bmp.width, bmp.height);
      bmp.close();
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

  const fileInput = (
    <input type="file" accept="image/*" className="sr" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
  );

  return (
    <div className="cam">
      <div className="cam-stage">
        <h1 className="sr">Terjemahkan tulisan lewat kamera</h1>
        <video ref={video} playsInline muted hidden={cam !== "nyala" || !!photo} aria-label="Tampilan kamera" />
        {cam === "nyala" && !photo && <div className="cam-frame" aria-hidden />}
        {cam !== "nyala" && !photo && (
          <div className="cam-off">
            <CameraIcon weight="fill" aria-hidden />
            <p>Arahkan kamera ke papan, menu, atau label. Terjemahannya muncul langsung di atas tulisan.</p>
            <button className="btn btn-sign" onClick={start} disabled={cam === "meminta"}>
              {cam === "meminta" ? "Menunggu izin kamera" : "Nyalakan kamera"}
            </button>
          </div>
        )}
        {photo && (
          <div className="shot" style={{ aspectRatio: `${photo.width} / ${photo.height}`, "--r": photo.width / photo.height } as React.CSSProperties}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.url} alt="Foto yang sedang diterjemahkan" />
            {!showOriginal && result?.blocks.map((b, i) => (
              <button key={i} className="label" data-on={active === i || undefined} data-unclear={b.unclear || undefined} style={labelStyle(b, photo)} onClick={() => setActive(i)} title={b.original}>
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
            <select value={from} onChange={(e) => { setFrom(e.target.value); if (photo && !ai) void read(photo, e.target.value); }} disabled={ai === true}>
              {ai ? <option value={from}>Dikenali otomatis</option> : Object.keys(LANGS).map((l) => <option key={l} value={l}>{langName(l)}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Terjemahkan ke</span>
            <select value={to} onChange={(e) => setTo(e.target.value)} disabled={!!progress}>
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
        {result?.warning && <p className="notice notice-warn"><WarningIcon weight="fill" aria-hidden /> {result.warning}</p>}
        {result?.summary && <p className="summary">{result.summary}</p>}
        {result && result.blocks.length > 0 && (
          <ol className="lines">
            {result.blocks.map((b, i) => (
              <li key={i} data-on={active === i || undefined}>
                <button className="line" onClick={() => { setActive(i); setShowOriginal(false); }}>
                  <strong>{b.unclear ? "Tidak terbaca jelas" : b.translation}</strong>
                  <span lang={ai ? undefined : from} dir={isRtl(from) ? "rtl" : undefined}>{b.unclear ? `${b.original} (mungkin salah baca)` : b.original}</span>
                </button>
                <button className="icon-btn" onClick={() => speak(b.original, from)} aria-label={`Dengarkan ${b.original}`}><SpeakerHighIcon weight="fill" /></button>
              </li>
            ))}
          </ol>
        )}
        {ai === false && (
          <p className="fine">Mode gratis: cocok untuk papan dan menu yang jelas. Foto dibaca di perangkat Anda, dan teksnya dikirim ke MyMemory untuk diterjemahkan. Jangan andalkan untuk alergi atau obat.</p>
        )}
        {ai && <p className="fine">Foto dikirim ke Claude untuk dibaca. Untuk alergi dan obat, tetap pastikan ke petugas.</p>}
      </div>
    </div>
  );
}

/** Ukuran huruf dipilih agar terjemahan muat di kotak tulisan aslinya. */
function labelStyle(b: SignBlock, p: Photo): React.CSSProperties {
  const w = b.box.w * 100;
  const h = (b.box.h * 100 * p.height) / p.width;
  const fit = Math.min(h * 0.8, Math.sqrt((w * h) / (b.translation.length * 0.62)));
  return {
    left: `${b.box.x * 100}%`,
    top: `${b.box.y * 100}%`,
    minWidth: `${w}%`,
    maxWidth: `${Math.max(w, Math.min(60, (1 - b.box.x) * 100))}%`,
    minHeight: `${b.box.h * 100}%`,
    fontSize: `max(11px, ${fit.toFixed(2)}cqw)`,
  };
}
