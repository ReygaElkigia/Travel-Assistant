"use client";

import {
  ArmchairIcon, ArrowBendUpLeftIcon, ArrowBendUpRightIcon, ArrowLeftIcon, ArrowUDownLeftIcon, ArrowUpIcon, DropIcon, FirstAidIcon, FlagCheckeredIcon,
  ForkKnifeIcon, HospitalIcon, MoneyIcon, MosqueIcon, NavigationArrowIcon, PlayIcon, PoliceCarIcon, SpeakerHighIcon, SpeakerSlashIcon, StorefrontIcon,
  ToiletIcon, TrainIcon, XIcon,
} from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { OriginNote } from "@/components/OriginNote";
import { useTrip } from "@/components/trip";
import { WalkMap, type Avatar } from "@/components/WalkMap";
import { around, askAgain, KINDS, kindOf, type Around, type AroundId, type Spot } from "@/lib/around";
import { distance, fmtDist, fmtDur, getRoute, type Route, type Step } from "@/lib/geo";
import { speak } from "@/lib/translate";
import type { Point } from "@/lib/types";
import { useCompass } from "@/lib/useCompass";
import { bearing, headingAt, makeTrack, pointAt, progress } from "@/lib/walk";

const ICON: Record<AroundId, typeof DropIcon> = {
  air: DropIcon, toilet: ToiletIcon, mushola: MosqueIcon, halal: ForkKnifeIcon, makan: ForkKnifeIcon, minimarket: StorefrontIcon, atm: MoneyIcon,
  transport: TrainIcon, duduk: ArmchairIcon, apotek: FirstAidIcon, klinik: HospitalIcon, polisi: PoliceCarIcon,
};
const STEP_ICON: Record<Step["icon"], typeof DropIcon> = {
  lurus: ArrowUpIcon, kiri: ArrowBendUpLeftIcon, kanan: ArrowBendUpRightIcon, balik: ArrowUDownLeftIcon, tiba: FlagCheckeredIcon,
};

const KEY = "tuntun.sekitar";
const FIRST: AroundId[] = ["air", "toilet", "mushola"];
/** Paling banyak papan per jenis, supaya peta tidak penuh. */
const PINS = 10;
const ROWS = 5;
/** Pengguna dianggap sampai pada jarak ini, dalam meter. */
const ARRIVE = 15;
/** Keluar jalur sejauh ini tiga kali berturut-turut: rute dihitung ulang. */
const LOST = 40;

type Walk = { real: boolean; along: number; at: Point; moving: boolean; done: boolean };

const icon = (s: Spot) => {
  const I = ICON[s.cat];
  return <I weight="fill" aria-hidden />;
};

/** Suara Indonesia tidak bisa membaca nama jalan beraksara lain, jadi nama itu hanya ditampilkan. */
const say = (text: string) => speak(text.replace(/ (?:ke|di) (?!arah )(?=.*[^\p{Script=Latin}\P{L}]).*$/u, ""), "id");

export function AroundView() {
  const { dest, me, origin, nearDest, lang, locate } = useTrip();
  const compass = useCompass();
  const [on, setOn] = useState<AroundId[]>(FIRST);
  const [area, setArea] = useState<Point>(origin);
  const [browsing, setBrowsing] = useState(false);
  const [panned, setPanned] = useState<Point | null>(null);
  const [found, setFound] = useState<Around>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState<Spot | null>(null);
  const [route, setRoute] = useState<Route | null>(null);
  const [routeError, setRouteError] = useState("");
  const [walk, setWalk] = useState<Walk | null>(null);
  const [voice, setVoice] = useState(true);
  const from = useRef(origin);
  from.current = origin;
  const now = useRef(walk);
  now.current = walk;
  /** Sejak Mulai jalan ditekan, rute hanya boleh diganti oleh panduan itu sendiri. */
  const guiding = useRef(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
      if (Array.isArray(saved)) setOn(KINDS.map((k) => k.id).filter((id) => saved.includes(id)));
    } catch {
      // Pilihan lama rusak atau diblokir: pakai pilihan awal.
    }
  }, []);

  const toggle = (id: AroundId) => {
    const next = on.includes(id) ? on.filter((x) => x !== id) : [...on, id];
    setOn(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Pilihan tetap berlaku untuk kunjungan ini.
    }
  };

  const stop = useCallback(() => {
    guiding.current = false;
    // Sudah sampai: kembali ke daftar. Berhenti di tengah jalan: hitung rute lagi dari posisi sekarang.
    setSelected((s) => (now.current?.done && now.current.real ? null : s && { ...s }));
    setWalk(null);
    compass.disable();
    speechSynthesis?.cancel();
  }, [compass]);

  // Posisi pengguna baru diketahui, atau tujuan diganti: cari lagi dari sana.
  useEffect(() => {
    setArea(from.current);
    setBrowsing(false);
    setPanned(null);
  }, [dest?.id, nearDest]);

  useEffect(() => {
    guiding.current = false;
    setSelected(null);
    setWalk(null);
  }, [dest?.id]);

  // Pengguna berjalan cukup jauh: daftar sekitar ikut berpindah.
  useEffect(() => {
    if (me && nearDest && !browsing && !selected && distance(me, area) > 250) setArea(me);
  }, [me, nearDest, browsing, selected, area]);

  const again = () => {
    askAgain();
    setRetry(retry + 1);
  };
  const wanted = on.join();
  useEffect(() => {
    if (!wanted) return setLoading(false);
    const ac = new AbortController();
    setLoading(true);
    setError("");
    around(wanted.split(",") as AroundId[], area, ac.signal, setFound)
      .catch((e) => !ac.signal.aborted && setError((e as Error).message))
      .finally(() => !ac.signal.aborted && setLoading(false));
    return () => ac.abort();
  }, [wanted, area, retry]);

  /** Per jenis, urut dari yang terdekat ke pengguna. */
  const groups = useMemo(() => {
    const base = browsing ? area : origin;
    return KINDS.filter((k) => on.includes(k.id)).map((k) => ({
      kind: k,
      reach: found[k.id]?.reach,
      list: (found[k.id]?.list ?? []).map((s) => ({ s, d: distance(base, s) })).sort((a, b) => a.d - b.d).slice(0, PINS),
    }));
  }, [found, on, origin, area, browsing]);
  const spots = useMemo(() => groups.flatMap((g) => g.list.map((x) => x.s)), [groups]);
  /** Rincian bisa menyusul setelah tempatnya dipilih. */
  const detail = selected && (spots.find((s) => s.id === selected.id && s.cat === selected.cat) ?? selected);
  const nearest = useMemo(() => new Map(groups.flatMap((g) => (g.list[0] ? [[g.list[0].s.id, fmtDist(g.list[0].d)] as const] : []))), [groups]);

  useEffect(() => {
    if (guiding.current) return;
    setRoute(null);
    setRouteError("");
    if (!selected) return;
    const ac = new AbortController();
    getRoute(from.current, selected, "foot", ac.signal).then(setRoute, (e) => !ac.signal.aborted && setRouteError((e as Error).message));
    return () => ac.abort();
  }, [selected, nearDest]);

  const track = useMemo(() => (route ? makeTrack(route) : null), [route]);
  const nextStep = track && walk ? track.stepAt.findIndex((at) => at > walk.along + 4) : -1;
  const step = nextStep >= 0 ? route!.steps[nextStep] : undefined;
  const toStep = step ? track!.stepAt[nextStep] - walk!.along : 0;
  const left = track && walk ? Math.max(0, track.total - walk.along) : 0;

  // Posisi sungguhan: cocokkan ke rute, dan hitung ulang kalau pengguna keluar jalur.
  const lost = useRef(0);
  const rerouting = useRef(false);
  const real = walk?.real && !walk.done;
  useEffect(() => {
    if (!real || !me || !track || !selected || !now.current) return;
    const before = now.current.along;
    const p = progress(track, me, before);
    lost.current = p.off > Math.max(LOST, me.accuracy * 1.5) ? lost.current + 1 : 0;
    const done = distance(me, selected) < ARRIVE || (p.off < LOST && track.total - p.along < 8);
    setWalk((w) => w && { ...w, along: p.along, at: p.off < 25 ? pointAt(track, p.along).at : me, moving: Math.abs(p.along - before) > 1, done });
    if (lost.current < 3 || rerouting.current) return;
    rerouting.current = true;
    getRoute(me, selected, "foot")
      .then((r) => {
        if (!guiding.current) return;
        lost.current = 0;
        setWalk((w) => w && { ...w, along: 0 });
        setRoute(r);
      }, () => {})
      .finally(() => { rerouting.current = false; });
  }, [me, real, track, selected]);

  // Pratinjau: tokoh berjalan sendiri, lebih cepat dari jalan kaki biasa.
  const demo = walk && !walk.real && !walk.done;
  useEffect(() => {
    if (!demo || !track) return;
    const speed = Math.min(40, Math.max(7, track.total / 45));
    let last = performance.now();
    const t = setInterval(() => {
      const now = performance.now();
      const add = (speed * Math.min(500, now - last)) / 1000;
      last = now;
      setWalk((w) => {
        if (!w) return w;
        const along = Math.min(track.total, w.along + add);
        return { ...w, along, at: pointAt(track, along).at, done: along >= track.total };
      });
    }, 100);
    return () => clearInterval(t);
  }, [demo, track]);

  // Setiap belokan dibacakan sekali, saat tinggal sekitar 40 meter.
  const said = useRef("");
  const soon = step && toStep < 40 ? nextStep : -1;
  const doneNow = Boolean(walk?.done);
  const isReal = Boolean(walk?.real);
  useEffect(() => {
    if (!isReal || !voice || !route) return;
    const key = doneNow ? "tiba" : `${route.distance}-${soon}`;
    if ((!doneNow && soon < 0) || said.current === key) return;
    said.current = key;
    const s = route.steps[soon];
    say(doneNow ? `Anda sampai di ${selected?.name}` : s.icon === "tiba" ? "Tujuan Anda sebentar lagi" : `Sebentar lagi, ${s.text}`);
  }, [isReal, voice, route, soon, doneNow, selected]);

  // Layar tidak boleh mati selama memandu.
  useEffect(() => {
    if (!isReal || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    let over = false;
    const hold = () => {
      if (document.hidden) return;
      navigator.wakeLock.request("screen").then((l) => { if (over) void l.release(); else lock = l; }, () => {});
    };
    hold();
    document.addEventListener("visibilitychange", hold);
    return () => {
      over = true;
      document.removeEventListener("visibilitychange", hold);
      void lock?.release();
    };
  }, [isReal]);

  const go = async () => {
    compass.enable();
    guiding.current = true;
    setRouteError("");
    try {
      const p = me ?? (await locate());
      if (distance(p, dest!) > 100_000) throw new Error(`Panduan mulai aktif saat Anda sudah di ${dest!.name}. Dari sini, coba dulu Pratinjau.`);
      // Rute yang tampil bisa jadi dihitung dari pusat kota, bukan dari posisi pengguna.
      const r = !route || !track || distance(p, track.pts[0]) > 30 ? await getRoute(p, selected!, "foot") : route;
      if (!guiding.current) return;
      setRoute(r);
      lost.current = 0;
      said.current = "";
      setWalk({ real: true, along: 0, at: p, moving: false, done: false });
      if (voice) say(`${fmtDist(r.distance)} ke ${selected!.name}. ${r.steps[0].text}`);
    } catch (e) {
      guiding.current = false;
      compass.disable();
      setRouteError((e as Error).message);
    }
  };
  const preview = () => {
    guiding.current = true;
    setWalk({ real: false, along: 0, at: pointAt(track!, 0).at, moving: true, done: false });
  };

  const ahead = track && walk ? headingAt(track, walk.along) : null;
  const facing = isReal && compass.heading !== null ? compass.heading : ahead;
  const avatar: Avatar = {
    at: walk?.at ?? origin,
    heading: facing ?? (selected ? bearing(origin, selected) : 0),
    moving: Boolean(walk?.moving && !walk.done),
    accuracy: nearDest && me && (!walk || walk.real) ? me.accuracy : 0,
  };

  const pick = useCallback((s: Spot) => {
    if (!guiding.current) setSelected(s);
  }, []);
  const onPan = useCallback((c: Point) => setPanned(c), []);
  const farPan = !selected && !walk && panned && distance(panned, area) > 500;

  const StepIcon = !step || walk?.done ? FlagCheckeredIcon : step.icon === "tiba" ? ArrowUpIcon : STEP_ICON[step.icon];
  return (
    <div className="around" data-walk={walk ? "" : undefined}>
      <div className="around-map">
        <h1 className="sr">Peta 3D sekitar</h1>
        <WalkMap center={area} avatar={avatar} spots={spots} nearest={nearest} selected={selected} route={route} guide={walk ? (facing ?? 0) : null} onPick={pick} onPan={onPan} icon={icon} />
        {walk && route && (
          <div className="turn" aria-live="polite">
            <StepIcon weight="bold" aria-hidden />
            <span>
              {walk.done || !step ? <strong>Anda sampai di {selected?.name}</strong> : <><strong>{step.icon === "tiba" ? `Ikuti garis biru ke ${selected?.name}` : step.text}</strong><small>{fmtDist(toStep)} lagi</small></>}
            </span>
            {walk.real && (
              <button className="icon-btn" aria-pressed={voice} onClick={() => { setVoice(!voice); speechSynthesis?.cancel(); }} aria-label={voice ? "Matikan suara" : "Nyalakan suara"}>
                {voice ? <SpeakerHighIcon weight="fill" /> : <SpeakerSlashIcon weight="fill" />}
              </button>
            )}
            <button className="icon-btn" onClick={stop} aria-label={walk.real ? "Hentikan panduan" : "Tutup pratinjau"}><XIcon weight="bold" /></button>
          </div>
        )}
        {!walk && !selected && (
          <div className="around-kinds" role="group" aria-label="Yang ditampilkan di peta">
            {KINDS.map((k) => {
              const I = ICON[k.id];
              return <button key={k.id} className="kind" data-cat={k.id} aria-pressed={on.includes(k.id)} onClick={() => toggle(k.id)}><I weight="fill" aria-hidden />{k.label}</button>;
            })}
          </div>
        )}
        {farPan && <button className="btn btn-ink around-here" onClick={() => { setFound({}); setArea(panned); setBrowsing(true); }}>Cari di area ini</button>}
      </div>

      <div className="around-panel">
        {walk && route ? (
          <div className="walk-left">
            <p className="eta"><strong>{walk.done ? "Sampai" : fmtDur((left / (route.distance || 1)) * route.duration)}</strong> {walk.done ? selected?.name : `${fmtDist(left)} ke ${selected?.name}`}</p>
            {!walk.real && <p className="muted">Ini pratinjau. Tokohnya berjalan lebih cepat dari Anda.</p>}
            <button className="btn" onClick={stop}>{walk.done ? "Selesai" : walk.real ? "Hentikan panduan" : "Tutup pratinjau"}</button>
          </div>
        ) : selected ? (
          <>
            <button className="more" onClick={() => setSelected(null)}><ArrowLeftIcon weight="bold" /> Semua tempat sekitar</button>
            <header className="spot-head">
              <span className="spot-icon" data-cat={selected.cat}>{icon(selected)}</span>
              <span>
                <h2>{detail!.name}</h2>
                {detail!.local && <p lang={lang}>{detail!.local}</p>}
                {selected.name !== kindOf(selected.cat).one && <p className="muted">{kindOf(selected.cat).label}</p>}
              </span>
            </header>
            {detail!.facts.length > 0 && <ul className="facts">{detail!.facts.map((f) => <li key={f}>{f}</li>)}</ul>}
            {route ? <p className="eta"><strong>{fmtDur(route.duration)}</strong> jalan kaki, {fmtDist(route.distance)}</p> : !routeError && <p className="progress" aria-live="polite">Menghitung rute…</p>}
            {routeError && <p className="notice notice-bad" role="alert">{routeError}</p>}
            <div className="actions">
              <button className="btn btn-sign" onClick={go} disabled={!route}><NavigationArrowIcon weight="fill" /> Mulai jalan</button>
              <button className="btn" onClick={preview} disabled={!track}><PlayIcon weight="fill" /> Pratinjau</button>
              <a className="btn" href={`https://www.google.com/maps/dir/?api=1&destination=${selected.lat},${selected.lon}&travelmode=walking`} target="_blank" rel="noreferrer">Google Maps</a>
            </div>
            <OriginNote />
          </>
        ) : (
          <>
            {browsing ? (
              <p className="origin">Dihitung dari area yang Anda pilih di peta. <button className="link" onClick={() => { setBrowsing(false); setPanned(null); setFound({}); setArea({ ...origin }); }}>Kembali ke {nearDest ? "posisi saya" : `pusat ${dest!.name}`}</button></p>
            ) : <OriginNote />}
            {loading && <p className="progress" aria-live="polite">{spots.length ? "Melengkapi rincian tempat…" : "Mencari tempat di sekitar…"}</p>}
            {error && <div className="notice notice-bad" role="alert"><p>{error}</p><button className="btn" onClick={again}>Coba lagi</button></div>}
            {!on.length && <p className="notice">Pilih yang ingin dilihat di atas peta, misalnya Toilet atau Air minum.</p>}
            {groups.map(({ kind, list, reach }) => (list.length ? (
              <section key={kind.id} className="near">
                <h2>{kind.label}</h2>
                <ol className="rows">
                  {list.slice(0, ROWS).map(({ s, d }) => (
                    <li key={s.id}>
                      <button className="row" onClick={() => pick(s)}>
                        <span className="spot-icon" data-cat={s.cat}>{icon(s)}</span>
                        <span><strong>{s.name}</strong>{(s.local || s.facts.length > 0) && <small>{[s.local, ...s.facts.slice(0, 2)].filter(Boolean).join(" · ")}</small>}</span>
                        <span className="row-dist">{fmtDist(d)}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              </section>
            ) : !loading && !error && reach !== undefined && (
              <p key={kind.id} className="muted">
                {reach ? `${kind.label}: tidak ada yang tercatat dalam ${fmtDist(reach)}.` : <>{kind.label}: server datanya sedang penuh. <button className="link" onClick={again}>Coba lagi</button></>}
              </p>
            )))}
          </>
        )}
        {!walk && <p className="fine">Data dari relawan OpenStreetMap, jadi bisa kurang lengkap atau sudah berubah. Jarak di daftar diukur lurus.</p>}
      </div>
    </div>
  );
}
