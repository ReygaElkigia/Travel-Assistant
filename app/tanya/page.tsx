"use client";

import { PaperPlaneRightIcon, StopIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useTrip } from "@/components/trip";
import { hasAi } from "@/lib/translate";
import type { ChatMessage } from "@/lib/types";

export default function TanyaPage() {
  const { dest, country } = useTrip();
  const [ai, setAi] = useState<boolean | null>(null);
  const [msgs, setMsgs] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const abort = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void hasAi().then(setAi);
    return () => abort.current?.abort();
  }, []);
  useEffect(() => { if (msgs.length) end.current?.scrollIntoView({ block: "end" }); }, [msgs]);

  const where = `${dest!.name}, ${country?.name ?? dest!.cc}`;
  const ideas = [
    `Saya punya 3 jam di ${dest!.name}. Sebaiknya ke mana?`,
    "Bagaimana cara naik kereta atau bus di sini?",
    "Makanan khas apa yang aman untuk Muslim?",
    "Paspor saya hilang. Apa yang harus dilakukan?",
  ];

  const ask = async (history: ChatMessage[]) => {
    setBusy(true);
    setError("");
    const ac = (abort.current = new AbortController());
    let answer = "";
    setMsgs([...history, { role: "assistant", content: "" }]);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ac.signal,
        // Percakapan dikirim mulai dari giliran pengguna, paling banyak 21 pesan terakhir.
        body: JSON.stringify({ messages: history.slice(-21), place: where, localTime: new Date().toLocaleString("id-ID") + " (jam ponsel)" }),
      });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => ({}))).error ?? "Pemandu tidak bisa dihubungi. Coba lagi.");
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += value;
        const lines = buf.split("\n");
        buf = lines.pop()!;
        for (const l of lines) {
          const d = JSON.parse(l) as { t?: string; error?: string };
          if (d.error) setError(d.error);
          if (d.t) answer += d.t;
        }
        setMsgs([...history, { role: "assistant", content: answer }]);
      }
    } catch (e) {
      if (!ac.signal.aborted) setError(e instanceof TypeError ? "Koneksi terputus. Coba lagi." : (e as Error).message);
    } finally {
      if (!answer) setMsgs(history);
      setBusy(false);
    }
  };

  const send = (content: string) => {
    if (!content.trim() || busy) return;
    setText("");
    const past = msgs.at(-1)?.role === "user" ? msgs.slice(0, -1) : msgs;
    void ask([...past, { role: "user", content: content.trim() }]);
  };

  if (ai === false) {
    return (
      <div className="chat">
        <h1>Tanya pemandu</h1>
        <div className="notice">
          <p><strong>Pemandu AI belum diaktifkan di situs ini.</strong> Pengelola situs perlu memasang akses Claude. Sementara itu, panduan yang sudah ditulis tetap bisa dipakai.</p>
          <div className="actions">
            <Link className="btn btn-ink" href="/budaya">Baca kebiasaan setempat</Link>
            <Link className="btn" href="/rute">Cari jalan</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="chat">
      <h1>Tanya pemandu</h1>
      {msgs.length === 0 && (
        <div className="ideas">
          <p className="muted">Pemandu tahu Anda sedang di {where}. Mulai dari salah satu ini, atau tulis sendiri.</p>
          <ul className="rows">{ideas.map((i) => <li key={i}><button className="row" disabled={busy || ai === null} onClick={() => send(i)}><span>{i}</span></button></li>)}</ul>
        </div>
      )}
      <ol className="msgs" aria-live="polite" aria-busy={busy}>
        {msgs.map((m, i) => <li key={i} data-role={m.role}>{m.content || <span className="progress">Sebentar, saya pikirkan…</span>}</li>)}
      </ol>
      {error && (
        <div className="notice notice-bad" role="alert">
          <p>{error}</p>
          {msgs.at(-1)?.role === "user" && <button className="btn" onClick={() => ask(msgs)}>Kirim ulang</button>}
        </div>
      )}
      <div ref={end} className="chat-end" />
      <form className="composer" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <input value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} placeholder="Tulis pertanyaan" aria-label="Pertanyaan untuk pemandu" />
        {busy
          ? <button type="button" className="btn btn-ink" onClick={() => abort.current?.abort()}><StopIcon weight="fill" /> Berhenti</button>
          : <button className="btn btn-ink" disabled={!text.trim() || !ai}><PaperPlaneRightIcon weight="fill" /> Kirim</button>}
      </form>
    </div>
  );
}
