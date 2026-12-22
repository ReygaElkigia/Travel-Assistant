"use client";

import { MagnifyingGlassIcon, NavigationArrowIcon, SpinnerGapIcon } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { getCountry } from "@/lib/countries";
import { searchCity, submitCity } from "@/lib/geo";
import type { Place } from "@/lib/types";
import { placeAt, useTrip } from "./trip";

const QUICK: [string, string, string, number, number][] = [
  ["Tokyo", "東京", "JP", 35.6812, 139.7671],
  ["Seoul", "서울", "KR", 37.5665, 126.978],
  ["Makkah", "مكة المكرمة", "SA", 21.4225, 39.8262],
  ["Bangkok", "กรุงเทพฯ", "TH", 13.7563, 100.5018],
  ["Istanbul", "İstanbul", "TR", 41.0082, 28.9784],
  ["Shanghai", "上海", "CN", 31.2304, 121.4737],
  ["Hanoi", "Hà Nội", "VN", 21.0285, 105.8542],
  ["Paris", "Paris", "FR", 48.8566, 2.3522],
  ["Singapura", "Singapore", "SG", 1.2903, 103.8519],
  ["Kuala Lumpur", "Kuala Lumpur", "MY", 3.139, 101.6869],
];

export function Picker({ onDone }: { onDone?: () => void }) {
  const { setDest, locate } = useTrip();
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Place[] | null>(null);
  const [error, setError] = useState("");
  const [locating, setLocating] = useState(false);
  // Saran sambil mengetik tidak tersedia: cari hanya saat tombol ditekan.
  const [manual, setManual] = useState(false);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    setError("");
    if (q.trim().length < 2) return setFound(null);
    const ac = new AbortController();
    const t = setTimeout(() => {
      searchCity(q.trim(), ac.signal).then(
        (r) => {
          if (ac.signal.aborted) return;
          setManual(!r);
          setFound(r);
        },
        (e) => !ac.signal.aborted && setError(e.message),
      );
    }, 350);
    return () => {
      clearTimeout(t);
      ac.abort();
    };
  }, [q]);

  const choose = (p: Place, here = false) => {
    setDest(p, here);
    onDone?.();
  };

  const submit = async () => {
    if (!manual || searching || q.trim().length < 2) return;
    setError("");
    setSearching(true);
    try {
      setFound(await submitCity(q.trim()));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSearching(false);
    }
  };

  const useHere = async () => {
    setError("");
    setLocating(true);
    try {
      choose(await placeAt(await locate()), true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLocating(false);
    }
  };

  return (
    <div className="picker">
      <button className="btn btn-sign btn-wide" onClick={useHere} disabled={locating}>
        {locating ? <SpinnerGapIcon className="spin" weight="bold" /> : <NavigationArrowIcon weight="fill" />}
        {locating ? "Mencari posisi Anda" : "Pakai lokasi saya sekarang"}
      </button>

      <form role="search" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <label className="field">
          <span>Atau cari kota tujuan</span>
          <span className="input-icon">
            <MagnifyingGlassIcon weight="bold" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Misalnya Osaka atau Madinah" autoComplete="off" enterKeyHint="search" readOnly={searching} />
          </span>
        </label>
        {manual && q.trim().length >= 2 && !found && (
          <button className="btn btn-ink btn-wide" disabled={searching}>
            {searching ? <SpinnerGapIcon className="spin" weight="bold" /> : <MagnifyingGlassIcon weight="bold" />}
            {searching ? "Mencari kota" : `Cari “${q.trim()}”`}
          </button>
        )}
      </form>

      {error && <p className="notice notice-bad" role="alert">{error}</p>}

      <ul className="rows" aria-live="polite">
        {found
          ? found.map((p) => (
              <li key={p.id}>
                <button className="row" onClick={() => choose(p)}>
                  <span><strong>{p.name}</strong><small>{p.area}</small></span>
                  {p.local && p.local !== p.name && <span className="row-local">{p.local}</span>}
                </button>
              </li>
            ))
          : QUICK.map(([name, local, cc, lat, lon]) => (
              <li key={name}>
                <button className="row" onClick={() => choose({ id: name, name, local, cc, lat, lon, area: getCountry(cc)!.name })}>
                  <span><strong>{name}</strong><small>{getCountry(cc)!.name}</small></span>
                  {local !== name && <span className="row-local" lang={getCountry(cc)!.lang}>{local}</span>}
                </button>
              </li>
            ))}
      </ul>
      {!!found?.length && <p className="fine">Data kota dari OpenStreetMap.</p>}
      {found?.length === 0 && <p className="muted">Tidak ada kota bernama “{q}”. Periksa ejaannya, atau tulis dalam bahasa Inggris.</p>}
    </div>
  );
}
