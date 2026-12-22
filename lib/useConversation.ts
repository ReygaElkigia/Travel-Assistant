"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { hasAi, sayAloud, translate } from "./translate";
import type { Translation } from "./types";
import { LISTEN_ERRORS, listenOnce, type Listening } from "./useListen";

export type Side = "saya" | "mereka";
export type Phase = "jeda" | "dengar" | "terjemah" | "bicara";
type Pair = Record<Side, string>;

const EMPTY: Pair = { saya: "", mereka: "" };
const other = (s: Side): Side => (s === "saya" ? "mereka" : "saya");
/** Terjemahan sementara diperjarang di mode gratis: jatah MyMemory hanya 5.000 karakter per hari. */
const DRAFT_GAP = { ai: 2000, gratis: 3500 };
/** Diam selama ini dianggap ujung kalimat: terjemahan dikerjakan duluan selagi mikrofon masih menunggu. */
const PAUSE = 600;
const QUIET_LIMIT = 4;

type Options = {
  local: string;
  /** Bacakan juga terjemahan ucapan orang setempat. Kalau tidak, giliran langsung berpindah ke pengguna. */
  readToMe: boolean;
  onTurn: (t: Translation & { source: string; from: string; to: string }) => void;
};

/**
 * Percakapan bergantian. Pengenal suara browser hanya memahami satu bahasa sekaligus,
 * jadi giliran berpindah sendiri setelah satu pihak selesai, dan bisa diambil alih kapan saja.
 */
export function useConversation(options: Options) {
  const opt = useRef(options);
  opt.current = options;
  const [phase, setPhase] = useState<Phase>("jeda");
  const [speaker, setSpeaker] = useState<Side>("mereka");
  /** Ucapan tiap pihak, dalam bahasanya sendiri. */
  const [said, setSaid] = useState<Pair>(EMPTY);
  /** Terjemahan ucapan lawan bicara, untuk dibaca pihak ini. */
  const [heard, setHeard] = useState<Pair>(EMPTY);
  const [message, setMessage] = useState("");
  // Naik setiap kali pengguna mengambil alih. Putaran lama berhenti sendiri.
  const round = useRef(0);
  const mic = useRef<Listening | null>(null);

  const halt = useCallback(() => {
    round.current++;
    mic.current?.abort();
    if ("speechSynthesis" in window) speechSynthesis.cancel();
  }, []);

  const pause = useCallback((why = "") => {
    halt();
    setPhase("jeda");
    setMessage(why);
  }, [halt]);

  const start = useCallback(async (first: Side) => {
    halt();
    const mine = round.current;
    const live = () => mine === round.current;
    setMessage("");
    // Safari hanya mengizinkan suara yang diawali ketukan, jadi dipancing di sini.
    if ("speechSynthesis" in window) speechSynthesis.speak(new SpeechSynthesisUtterance(" "));
    let gap = DRAFT_GAP.gratis;
    void hasAi().then((on) => { if (on) gap = DRAFT_GAP.ai; });

    let who = first;
    let quiet = 0;
    while (live()) {
      const me = who;
      const you = other(me);
      const from = me === "saya" ? "id" : opt.current.local;
      const to = me === "saya" ? opt.current.local : "id";
      setSpeaker(me);
      setPhase("dengar");

      let open = true;
      let draftAt = 0;
      let drafted = 0;
      let newest = 0;
      let still: ReturnType<typeof setTimeout> | undefined;
      // Kalimat yang sama tidak diterjemahkan dua kali.
      const jobs = new Map<string, Promise<Translation>>();
      const ask = (text: string) => {
        let job = jobs.get(text);
        if (!job) {
          job = translate(text, from, to);
          jobs.set(text, job);
          job.catch(() => jobs.delete(text));
        }
        return job;
      };
      const draft = (text: string) => {
        const n = ++newest;
        draftAt = Date.now();
        drafted = text.length;
        ask(text).then((t) => { if (live() && open && n === newest) setHeard((h) => ({ ...h, [you]: t.text })); }, () => {});
      };
      const onText = (text: string) => {
        if (!text || !live() || !open) return;
        if (!draftAt) {
          draftAt = Date.now();
          setMessage("");
          setSaid({ ...EMPTY, [me]: text });
          setHeard((h) => ({ ...h, [you]: "" }));
        } else setSaid((s) => ({ ...s, [me]: text }));
        clearTimeout(still);
        still = setTimeout(() => { if (live() && open) draft(text); }, PAUSE);
        if (Date.now() - draftAt >= gap && text.length - drafted >= 6) draft(text);
      };

      // Mikrofon sebelumnya harus benar-benar mati dulu, kalau tidak browser menolak yang baru.
      const before = mic.current;
      if (before) await before.done;
      if (!live()) return;
      const job = listenOnce(from, onText);
      mic.current = job;
      const { text, error } = await job.done;
      if (mic.current === job) mic.current = null;
      clearTimeout(still);
      if (!live()) return;

      if (!text) {
        if (error && error !== "no-speech") {
          return pause(error === "aborted" ? "Mikrofon terhenti. Ketuk mikrofon untuk melanjutkan." : LISTEN_ERRORS[error] ?? "Suara tidak bisa dikenali. Ketuk mikrofon untuk mencoba lagi.");
        }
        if (++quiet >= QUIET_LIMIT) return pause("Dijeda karena tidak ada suara. Ketuk mikrofon untuk melanjutkan.");
        continue;
      }
      quiet = 0;
      setSaid((s) => ({ ...s, [me]: text }));
      setPhase("terjemah");
      let t: Translation;
      try {
        t = await ask(text);
      } catch (e) {
        if (live()) pause((e as Error).message);
        return;
      } finally {
        open = false;
      }
      if (!live()) return;
      setHeard((h) => ({ ...h, [you]: t.text }));
      opt.current.onTurn({ ...t, source: text, from, to });
      if (me === "saya" || opt.current.readToMe) {
        setPhase("bicara");
        const spoken = await sayAloud(t.text, to);
        if (!live()) return;
        if (!spoken) setMessage(me === "saya" ? "Perangkat ini tidak punya suara untuk bahasa mereka. Tunjukkan layarnya." : "Perangkat ini tidak punya suara bahasa Indonesia.");
        // Jeda sebentar supaya mikrofon tidak menangkap ujung suara ponsel sendiri.
        await new Promise((r) => setTimeout(r, 250));
      }
      who = you;
    }
  }, [halt, pause]);

  const reset = useCallback(() => {
    pause();
    setSaid(EMPTY);
    setHeard(EMPTY);
  }, [pause]);

  useEffect(() => {
    const hide = () => { if (document.hidden && mic.current) pause("Dijeda karena layar ditutup. Ketuk mikrofon untuk melanjutkan."); };
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      halt();
    };
  }, [halt, pause]);

  return { phase, speaker, said, heard, message, start, pause, reset };
}
