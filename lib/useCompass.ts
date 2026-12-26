import { useCallback, useEffect, useState } from "react";
import { turnBy } from "./walk";

type IosOrientation = DeviceOrientationEvent & { webkitCompassHeading?: number };
type IosCtor = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<PermissionState> };

/** Arah hadap ponsel dari kompas, atau null kalau perangkat tidak punya. */
export function useCompass() {
  const [on, setOn] = useState(false);
  const [heading, setHeading] = useState<number | null>(null);

  useEffect(() => {
    if (!on) return;
    let smooth: number | null = null;
    let shown = 0;
    const read = (e: Event) => {
      const o = e as IosOrientation;
      let h: number;
      if (typeof o.webkitCompassHeading === "number") h = o.webkitCompassHeading;
      else if (o.absolute && o.alpha !== null) h = 360 - o.alpha + (screen.orientation?.angle ?? 0);
      else return;
      // Kompas ponsel bergetar, jadi dihaluskan dan perubahan kecil diabaikan.
      smooth = smooth === null ? h : (smooth + turnBy(smooth, h) * 0.15 + 360) % 360;
      const now = Date.now();
      if (now - shown < 120) return;
      shown = now;
      const next = Math.round(smooth);
      setHeading((old) => (old !== null && Math.abs(turnBy(old, next)) < 4 ? old : next));
    };
    window.addEventListener("deviceorientationabsolute", read);
    window.addEventListener("deviceorientation", read);
    return () => {
      window.removeEventListener("deviceorientationabsolute", read);
      window.removeEventListener("deviceorientation", read);
      setHeading(null);
    };
  }, [on]);

  /** iPhone dan Chrome terbaru hanya memberi izin kalau diminta langsung dari ketukan. */
  const enable = useCallback(() => {
    const sensor = window.DeviceOrientationEvent as IosCtor | undefined;
    if (sensor?.requestPermission) sensor.requestPermission().then((r) => setOn(r === "granted"), () => {});
    else setOn(true);
  }, []);

  return { heading, enable, disable: useCallback(() => setOn(false), []) };
}
