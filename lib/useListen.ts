"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LANGS } from "./countries";

type Rec = {
  lang: string;
  interimResults: boolean;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void;
  onerror: (e: { error: string }) => void;
  onend: () => void;
  start(): void;
  stop(): void;
  abort(): void;
};

const ERRORS: Record<string, string> = {
  "not-allowed": "Izin mikrofon ditolak. Aktifkan mikrofon untuk situs ini, atau ketik saja.",
  "no-speech": "Suara tidak terdengar. Dekatkan ponsel, lalu coba lagi.",
  network: "Pengenalan suara butuh internet. Periksa koneksi, atau ketik saja.",
  "language-not-supported": "Browser ini belum mengenali suara bahasa tersebut. Ketik saja.",
};

/** Mikrofon ke teks memakai Web Speech API. Tidak tersedia di semua browser. */
export function useListen(onText: (text: string, final: boolean) => void, onError: (msg: string) => void) {
  const [supported, setSupported] = useState(true);
  const [listening, setListening] = useState<string | null>(null);
  const rec = useRef<Rec | null>(null);
  const cb = useRef({ onText, onError });
  cb.current = { onText, onError };

  useEffect(() => {
    setSupported("webkitSpeechRecognition" in window || "SpeechRecognition" in window);
    return () => rec.current?.abort();
  }, []);

  const toggle = useCallback((lang: string) => {
    if (rec.current) return rec.current.stop();
    const w = window as unknown as Record<string, (new () => Rec) | undefined>;
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = LANGS[lang]?.speech ?? lang;
    r.interimResults = true;
    r.onresult = (e) => {
      const all = Array.from(e.results);
      cb.current.onText(all.map((x) => x[0].transcript).join(""), all.every((x) => x.isFinal));
    };
    r.onerror = (e) => {
      if (e.error !== "aborted") cb.current.onError(ERRORS[e.error] ?? "Suara tidak bisa dikenali. Coba lagi, atau ketik saja.");
    };
    r.onend = () => {
      rec.current = null;
      setListening(null);
    };
    rec.current = r;
    setListening(lang);
    r.start();
  }, []);

  return { supported, listening, toggle };
}
