"use client";

import {
  ArrowBendUpLeftIcon, ArrowBendUpRightIcon, ArrowLeftIcon, ArrowUDownLeftIcon, ArrowUpIcon, BicycleIcon, CarIcon, FlagCheckeredIcon,
  MagnifyingGlassIcon, NavigationArrowIcon, PersonSimpleWalkIcon, SpeakerHighIcon, TaxiIcon, TrainIcon, XIcon,
} from "@phosphor-icons/react";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { MapView } from "@/components/MapView";
import { useTrip } from "@/components/trip";
import { isRtl } from "@/lib/countries";
import { CATEGORIES, distance, fmtDist, fmtDur, getRoute, nearby, searchPlace, type CategoryId, type Mode, type Route, type Step } from "@/lib/geo";
import { PHRASEBOOK, TAKE_ME } from "@/lib/phrases";
import { speak } from "@/lib/translate";
import type { Place } from "@/lib/types";

const MODES: { id: Mode; label: string; Icon: typeof CarIcon }[] = [
  { id: "foot", label: "Jalan kaki", Icon: PersonSimpleWalkIcon },
  { id: "bike", label: "Sepeda", Icon: BicycleIcon },
  { id: "car", label: "Mobil", Icon: CarIcon },
];

const STEP_ICON: Record<Step["icon"], typeof CarIcon> = {
  lurus: ArrowUpIcon, kiri: ArrowBendUpLeftIcon, kanan: ArrowBendUpRightIcon, balik: ArrowUDownLeftIcon, tiba: FlagCheckeredIcon,
};

/** Jarak ke belokan yang dianggap sudah tercapai, dalam meter. */
const REACHED = 25;

export function RouteView() {
  const { dest, me, origin, nearDest, lang, locate } = useTrip();
  const wanted = useSearchParams().get("cari") as CategoryId | null;
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<CategoryId | null>(null);
  const [places, setPlaces] = useState<Place[]>([]);
  const [status, setStatus] = useState<"diam" | "mencari" | "kosong">("diam");
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Place | null>(null);
  const [mode, setMode] = useState<Mode>("foot");
  const [route, setRoute] = useState<Route | null>(null);
  const [routing, setRouting] = useState(false);
  const [guide, setGuide] = useState<number | null>(null);
  const card = useRef<HTMLDialogElement>(null);
  const from = useRef(origin);
  from.current = origin;
  const job = useRef(0);

  const run = useCallback(async (find: () => Promise<Place[]>) => {
    const id = ++job.current;
    setSelected(null);
    setRoute(null);
    setGuide(null);
    setError("");
    setPlaces([]);
    setStatus("mencari");
    try {
      const r = await find();
      if (id !== job.current) return;
      setPlaces(r);
      setStatus(r.length ? "diam" : "kosong");
    } catch (e) {
      if (id !== job.current) return;
      setError((e as Error).message);
      setStatus("diam");
    }
  }, []);

  const pickCat = useCallback((id: CategoryId) => {
    setCat(id);
    setQ("");
    void run(() => nearby(id, from.current));
  }, [run]);

  useEffect(() => {
    if (!wanted || !CATEGORIES.some((c) => c.id === wanted)) return;
    pickCat(wanted);
    document.getElementById(`cat-${wanted}`)?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [wanted, pickCat]);

  // Tujuan diganti dari bilah atas: hasil lama tidak berlaku lagi.
  const destId = useRef(dest!.id);
  useEffect(() => {
    if (destId.current === dest!.id) return;
    destId.current = dest!.id;
    job.current++;
    setPlaces([]);
    setSelected(null);
    setRoute(null);
    setGuide(null);
    setCat(null);
    setStatus("diam");
  }, [dest]);

  useEffect(() => {
    if (!selected) return;
    const ac = new AbortController();
    setRoute(null);
    setGuide(null);
    setError("");
    setRouting(true);
    getRoute(from.current, selected, mode, ac.signal)
      .then(setRoute, (e) => !ac.signal.aborted && setError(e.message))
      .finally(() => !ac.signal.aborted && setRouting(false));
    return () => ac.abort();
  }, [selected, mode, nearDest]);

  // Maju ke petunjuk berikutnya saat pengguna sampai di titik belokan.
  useEffect(() => {
    if (guide === null || !route || !me) return;
    const next = route.steps[guide + 1];
    if (!next || distance(me, next.at) > REACHED) return;
    const after = route.steps[guide + 2];
    speak(after ? `${next.text}. Lalu ${fmtDist(next.distance)} lagi, ${after.text}` : next.text, "id");
    setGuide(guide + 1);
  }, [me, guide, route]);

  const startGuide = async () => {
    try {
      const p = me ?? (await locate());
      if (distance(p, dest!) > 100_000) throw new Error("Panduan langkah aktif saat Anda sudah berada di kota tujuan.");
      setGuide(0);
      speak(`${route!.steps[0].text}. Lalu ${fmtDist(route!.steps[0].distance)} lagi, ${route!.steps[1]?.text ?? ""}`, "id");
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const pick = useCallback((p: Place) => setSelected(p), []);
  const back = () => {
    setSelected(null);
    setRoute(null);
    setGuide(null);
    setError("");
  };

  const next = guide !== null && route ? route.steps[guide + 1] : undefined;
  const NextIcon = next ? STEP_ICON[next.icon] : FlagCheckeredIcon;
  const takeMe = PHRASEBOOK[lang]?.[TAKE_ME];
  const gmaps = (travelmode: string) =>
    selected && `https://www.google.com/maps/dir/?api=1&destination=${selected.lat},${selected.lon}&travelmode=${travelmode}${nearDest ? "" : `&origin=${origin.lat},${origin.lon}`}`;

  return (
    <div className="route">
      <div className="route-map">
        <MapView center={origin} me={nearDest ? me : null} places={places} selected={selected} route={route} follow={guide !== null} onPick={pick} />
        {guide !== null && (
          <div className="turn" aria-live="assertive">
            <NextIcon weight="bold" aria-hidden />
            <span>
              {next ? <><strong>{next.text}</strong><small>{me ? `${fmtDist(distance(me, next.at))} lagi` : ""}</small></> : <strong>Anda sampai di {selected?.name}</strong>}
            </span>
            <button className="icon-btn" onClick={() => setGuide(null)} aria-label="Hentikan panduan"><XIcon weight="bold" /></button>
          </div>
        )}
      </div>

      <div className="route-panel">
        {!selected ? (
          <>
            <h1 className="sr">Cari jalan</h1>
            <form className="search" role="search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) { setCat(null); void run(() => searchPlace(q.trim(), from.current)); } }}>
              <span className="input-icon">
                <MagnifyingGlassIcon weight="bold" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nama tempat atau alamat" aria-label="Nama tempat atau alamat" enterKeyHint="search" />
              </span>
              <button className="btn btn-ink">Cari</button>
            </form>
            <div className="chips chips-scroll">
              {CATEGORIES.map((c) => <button key={c.id} id={`cat-${c.id}`} className="chip" aria-pressed={cat === c.id} onClick={() => pickCat(c.id)}>{c.label}</button>)}
            </div>
            <OriginNote />
            {error && <p className="notice notice-bad" role="alert">{error}</p>}
            {status === "mencari" && <p className="progress" aria-live="polite">Mencari di sekitar {nearDest ? "Anda" : dest!.name}…</p>}
            {status === "kosong" && <p className="notice">Tidak ada hasil di sekitar sini. Coba kata lain, atau tulis nama tempatnya dalam bahasa Inggris.</p>}
            {status === "diam" && !places.length && !error && <p className="muted">Cari nama tempat, atau ketuk salah satu kebutuhan di atas.</p>}
            <ol className="rows">
              {places.map((p, i) => (
                <li key={p.id}>
                  <button className="row" onClick={() => setSelected(p)}>
                    <span className="num" aria-hidden>{i + 1}</span>
                    <span><strong>{p.name}</strong><small>{p.local && p.local !== p.name ? `${p.local} · ` : ""}{p.area}</small></span>
                    <span className="row-dist">{fmtDist(distance(origin, p))}</span>
                  </button>
                </li>
              ))}
            </ol>
          </>
        ) : (
          <>
            <button className="more" onClick={back}><ArrowLeftIcon weight="bold" /> {places.length ? "Kembali ke hasil" : "Cari tempat lain"}</button>
            <header className="place-head">
              <h1>{selected.name}</h1>
              {selected.local && selected.local !== selected.name && <p lang={lang}>{selected.local}</p>}
              <p className="muted">{selected.area}</p>
            </header>
            <div className="modes" role="group" aria-label="Cara bepergian">
              {MODES.map(({ id, label, Icon }) => (
                <button key={id} aria-pressed={mode === id} onClick={() => setMode(id)}><Icon weight="fill" aria-hidden />{label}</button>
              ))}
              <a href={gmaps("transit")!} target="_blank" rel="noreferrer" aria-label="Kereta dan bus, buka di Google Maps"><TrainIcon weight="fill" aria-hidden />Kereta, bus</a>
            </div>
            <OriginNote />
            {error && <p className="notice notice-bad" role="alert">{error}</p>}
            {routing && <p className="progress" aria-live="polite">Menghitung rute…</p>}
            {route && <p className="eta"><strong>{fmtDur(route.duration)}</strong> {fmtDist(route.distance)}</p>}
            <div className="actions">
              {route && guide === null && <button className="btn btn-sign" onClick={startGuide}><NavigationArrowIcon weight="fill" /> Pandu saya</button>}
              <button className="btn" onClick={() => card.current?.showModal()}><TaxiIcon weight="fill" /> Tunjukkan ke sopir</button>
              <a className="btn" href={gmaps(mode === "car" ? "driving" : mode === "bike" ? "bicycling" : "walking")!} target="_blank" rel="noreferrer">Buka di Google Maps</a>
            </div>
            {route && (
              <ol className="steps">
                {route.steps.map((s, i) => {
                  const Icon = STEP_ICON[s.icon];
                  return (
                    <li key={i} aria-current={guide !== null && i === guide + 1 ? "step" : undefined} data-done={(guide !== null && i <= guide) || undefined}>
                      <Icon weight="bold" aria-hidden /><span>{s.text}</span>{s.distance > 5 && <small>{fmtDist(s.distance)}</small>}
                    </li>
                  );
                })}
              </ol>
            )}
            <dialog ref={card} className="driver" aria-label="Kartu alamat untuk sopir">
              <button className="icon-btn" onClick={() => card.current?.close()} aria-label="Tutup"><XIcon weight="bold" /></button>
              <div lang={lang} dir={isRtl(lang) ? "rtl" : undefined}>
                {takeMe && <p className="driver-ask">{takeMe[0]}</p>}
                <p className="driver-name">{selected.local ?? selected.name}</p>
                <p className="driver-addr">{selected.localAddress ?? selected.area}</p>
              </div>
              <button className="btn btn-ink" onClick={() => speak(`${takeMe?.[0] ?? ""} ${selected.local ?? selected.name}`, lang)}><SpeakerHighIcon weight="fill" /> Bacakan</button>
            </dialog>
          </>
        )}
        <p className="fine">Data peta dari OpenStreetMap. Periksa kondisi jalan di lapangan, terutama malam hari.</p>
      </div>
    </div>
  );
}

function OriginNote() {
  const { dest, me, nearDest, locate } = useTrip();
  const [msg, setMsg] = useState("");
  if (nearDest) return <p className="origin"><span className="origin-dot" /> Dari posisi Anda sekarang</p>;
  return (
    <div className="origin">
      <span className="origin-dot origin-off" />
      <span>{msg || (me ? `Dari pusat ${dest!.name}, karena Anda belum berada di sana` : `Dari pusat ${dest!.name}`)}</span>
      {!me && <button className="link" onClick={() => locate().catch((e) => setMsg(e.message))}>Pakai posisi saya</button>}
    </div>
  );
}
