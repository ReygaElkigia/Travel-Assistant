"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { getCountry, type Country } from "@/lib/countries";
import { distance, reverse } from "@/lib/geo";
import type { Fix } from "@/lib/motion";
import type { Place, Point } from "@/lib/types";

type Dest = Place & { here: boolean };

const toFix = ({ coords, timestamp }: GeolocationPosition): Fix => ({
  lat: coords.latitude,
  lon: coords.longitude,
  accuracy: coords.accuracy,
  speed: coords.speed ?? null,
  course: Number.isFinite(coords.heading) ? coords.heading : null,
  time: timestamp ?? Date.now(),
});

type Trip = {
  ready: boolean;
  dest: Dest | null;
  country: Country | undefined;
  /** Bahasa setempat di tujuan. */
  lang: string;
  me: Fix | null;
  /** Titik awal: posisi pengguna bila dekat tujuan, selain itu pusat tujuan. */
  origin: Point;
  nearDest: boolean;
  setDest: (p: Place, here?: boolean) => void;
  locate: () => Promise<Fix>;
};

const Ctx = createContext<Trip | null>(null);
const KEY = "tuntun.tujuan";

const GEO_ERROR: Record<number, string> = {
  1: "Izin lokasi ditolak. Aktifkan lokasi untuk situs ini di pengaturan browser, atau pilih kota sendiri.",
  2: "Posisi Anda tidak ditemukan. Pilih kota sendiri, atau coba lagi di tempat terbuka.",
  3: "Pencarian posisi terlalu lama. Coba lagi, atau pilih kota sendiri.",
};

export function TripProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [dest, setDestState] = useState<Dest | null>(null);
  const [me, setMe] = useState<Fix | null>(null);
  const watch = useRef<number | null>(null);

  const follow = useCallback(() => {
    if (watch.current !== null) return;
    watch.current = navigator.geolocation.watchPosition(
      (p) => setMe(toFix(p)),
      () => {},
      { enableHighAccuracy: true, maximumAge: 0 },
    );
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved) setDestState(JSON.parse(saved));
    } catch {
      // Penyimpanan rusak atau diblokir: mulai dari pilihan tujuan.
    }
    setReady(true);
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((p) => p.state === "granted" && follow())
      .catch(() => {});
    return () => {
      if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
      watch.current = null;
    };
  }, [follow]);

  const setDest = useCallback((p: Place, here = false) => {
    const next = { ...p, here };
    setDestState(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Tujuan tetap berlaku untuk kunjungan ini.
    }
  }, []);

  const locate = useCallback(
    () =>
      new Promise<Fix>((ok, no) => {
        if (!("geolocation" in navigator)) return no(new Error("Perangkat ini tidak bisa membagikan lokasi. Pilih kota sendiri."));
        navigator.geolocation.getCurrentPosition(
          (found) => {
            const p = toFix(found);
            setMe(p);
            follow();
            ok(p);
          },
          (e) => no(new Error(GEO_ERROR[e.code] ?? GEO_ERROR[2])),
          { enableHighAccuracy: true, timeout: 12_000, maximumAge: 30_000 },
        );
      }),
    [follow],
  );

  const value = useMemo<Trip>(() => {
    const country = getCountry(dest?.cc);
    const nearDest = Boolean(me && dest && distance(me, dest) < 100_000);
    return {
      ready,
      dest,
      country,
      lang: country?.lang ?? "en",
      me,
      nearDest,
      origin: nearDest ? me! : { lat: dest?.lat ?? 0, lon: dest?.lon ?? 0 },
      setDest,
      locate,
    };
  }, [ready, dest, me, setDest, locate]);

  return <Ctx value={value}>{children}</Ctx>;
}

export function useTrip() {
  const t = useContext(Ctx);
  if (!t) throw new Error("useTrip dipakai di luar TripProvider");
  return t;
}

export async function placeAt(p: Point): Promise<Place> {
  const hit = await reverse(p);
  if (!hit) throw new Error("Nama tempat ini tidak ditemukan. Pilih kota sendiri.");
  return { ...hit, lat: p.lat, lon: p.lon };
}
