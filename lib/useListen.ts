"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LANGS } from "./countries";

type Rec = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void;
  onerror: (e: { error: string }) => void;
  onend: () => void;
  start(): void;
  stop(): void;
  abort(): void;
};

export const LISTEN_ERRORS: Record<string, string> = {
  "not-allowed": "Izin mikrofon ditolak. Aktifkan mikrofon untuk situs ini, atau ketik saja.",
  "no-speech": "Suara tidak terdengar. Dekatkan ponsel, lalu coba lagi.",
  network: "Pengenalan suara butuh internet. Periksa koneksi, atau ketik saja.",
  "language-not-supported": "Browser ini belum mengenali suara bahasa tersebut. Ketik saja.",
};

function recognizer() {
  const w = window as unknown as Record<string, (new () => Rec) | undefined>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export type Listening = { done: Promise<{ text: string; error: string }>; abort: () => void };

/** Mendengar satu giliran bicara, selesai sendiri setelah pembicara diam. */
export function listenOnce(lang: string, onText: (text: string) => void): Listening {
  const Ctor = recognizer();
  if (!Ctor) return { done: Promise.resolve({ text: "", error: "not-allowed" }), abort: () => {} };
  const r = new Ctor();
  // Chrome Android mengulang-ulang hasil di mode continuous, dan sudah berhenti sendiri setelah satu kalimat.
  const android = /android/i.test(navigator.userAgent);
  r.lang = LANGS[lang]?.speech ?? lang;
  r.interimResults = true;
  r.continuous = !android;
  let abort = () => {};
  const done = new Promise<{ text: string; error: string }>((resolve) => {
    let text = "";
    let error = "";
    let silence: ReturnType<typeof setTimeout> | undefined;
    let giveUp: ReturnType<typeof setTimeout> | undefined;
    const finish = () => {
      clearTimeout(silence);
      clearTimeout(giveUp);
      resolve({ text, error });
    };
    const end = (how: "stop" | "abort") => {
      clearTimeout(silence);
      // Sebagian browser tidak selalu mengabarkan bahwa mikrofon sudah mati.
      giveUp ??= setTimeout(finish, 1500);
      try { r[how](); } catch { finish(); }
    };
    abort = () => end("abort");
    r.onresult = (e) => {
      text = Array.from(e.results).map((x) => x[0].transcript.trim()).filter(Boolean).join(" ").slice(0, 480);
      onText(text);
      clearTimeout(silence);
      if (giveUp) return;
      if (text.length >= 400) return end("stop");
      silence = setTimeout(() => end("stop"), android ? 2500 : 1500);
    };
    r.onerror = (e) => { error = e.error; };
    r.onend = finish;
    try { r.start(); } catch { error = "aborted"; finish(); }
  });
  return { done, abort: () => abort() };
}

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
    const Ctor = recognizer();
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = LANGS[lang]?.speech ?? lang;
    r.interimResults = true;
    r.onresult = (e) => {
      const all = Array.from(e.results);
      cb.current.onText(all.map((x) => x[0].transcript).join(""), all.every((x) => x.isFinal));
    };
    r.onerror = (e) => {
      if (e.error !== "aborted") cb.current.onError(LISTEN_ERRORS[e.error] ?? "Suara tidak bisa dikenali. Coba lagi, atau ketik saja.");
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
