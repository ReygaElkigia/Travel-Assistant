"use client";

import { ArrowsOutIcon, ChatsIcon, MicrophoneIcon, SpeakerHighIcon, StopIcon, XIcon } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { LiveTalk } from "@/components/LiveTalk";
import { useTrip } from "@/components/trip";
import { isRtl, langName } from "@/lib/countries";
import { PHRASEBOOK, PHRASES } from "@/lib/phrases";
import { hasAi, speak, translate } from "@/lib/translate";
import type { Translation } from "@/lib/types";
import { useListen } from "@/lib/useListen";

type Turn = Translation & { id: number; source: string; from: string; to: string };
type Big = { text: string; latin?: string | null; lang: string };

export default function BicaraPage() {
  const trip = useTrip();
  const local = trip.lang === "id" ? "en" : trip.lang;
  const [side, setSide] = useState<"saya" | "mereka">("saya");
  const [text, setText] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ai, setAi] = useState<boolean | null>(null);
  const [big, setBig] = useState<Big | null>(null);
  const [live, setLive] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const from = side === "saya" ? "id" : local;
  const to = side === "saya" ? local : "id";

  useEffect(() => void hasAi().then(setAi), []);

  const add = (t: Omit<Turn, "id">) => setTurns((x) => [{ ...t, id: Date.now() }, ...x].slice(0, 30));

  const send = async (raw: string) => {
    const source = raw.trim();
    if (!source || busy) return;
    setBusy(true);
    setError("");
    try {
      const t = await translate(source, from, to);
      add({ ...t, source, from, to });
      setText("");
      speak(t.text, to);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const mic = useListen((t, final) => { setText(t); if (final) void send(t); }, setError);
  const show = (b: Big) => { setBig(b); dialog.current?.showModal(); };
  const phrases = PHRASEBOOK[local];

  return (
    <div className="talk">
      <section className="talk-main">
        <h1>Bicara</h1>
        {mic.supported && (
          <div className="live-start">
            <p>Orang setempat bicara, terjemahannya langsung muncul. Setelah itu giliran Anda menjawab.</p>
            <button className="btn btn-sign btn-wide" onClick={() => setLive(true)}><ChatsIcon weight="fill" /> Percakapan langsung</button>
            <p className="fine">Suara diolah layanan browser Anda, lalu teksnya diterjemahkan {ai ? "Claude" : "MyMemory"}. Jangan sebutkan data rahasia.</p>
          </div>
        )}
        <h2>Satu kalimat saja</h2>
        <div className="sides" role="group" aria-label="Siapa yang bicara">
          <button aria-pressed={side === "saya"} onClick={() => setSide("saya")}>Saya<small>Indonesia</small></button>
          <button aria-pressed={side === "mereka"} onClick={() => setSide("mereka")}>Orang setempat<small>{langName(local)}</small></button>
        </div>
        <form className="speak" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
          <label className="sr" htmlFor="ucapan">Kalimat dalam bahasa {langName(from)}</label>
          <textarea
            id="ucapan" rows={3} maxLength={480} value={text} lang={from} dir={isRtl(from) ? "rtl" : undefined}
            placeholder={mic.listening ? "Silakan bicara" : side === "saya" ? "Tulis atau ucapkan kalimat Anda" : `Serahkan ponsel, minta mereka bicara dalam bahasa ${langName(local)}`}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(text); } }}
          />
          <div className="actions">
            {mic.supported && (
              <button type="button" className="btn btn-sign" aria-pressed={!!mic.listening} onClick={() => { setError(""); mic.toggle(from); }}>
                {mic.listening ? <StopIcon weight="fill" /> : <MicrophoneIcon weight="fill" />}
                {mic.listening ? "Selesai bicara" : "Mulai bicara"}
              </button>
            )}
            <button className="btn btn-ink" disabled={!text.trim() || busy}>{busy ? "Menerjemahkan" : "Terjemahkan"}</button>
          </div>
        </form>
        {!mic.supported && <p className="fine">Browser ini belum mendukung input suara. Chrome dan Safari mendukungnya.</p>}
        {error && <p className="notice notice-bad" role="alert">{error}</p>}

        <ol className="turns" aria-live="polite">
          {turns.map((t) => (
            <li key={t.id} data-side={t.from === "id" ? "saya" : "mereka"}>
              <p className="turn-src" lang={t.from}>{t.source}</p>
              <p className="turn-out" lang={t.to} dir={isRtl(t.to) ? "rtl" : undefined}>{t.text}</p>
              {t.latin && <p className="turn-latin">{t.latin}</p>}
              {t.note && <p className="turn-note">{t.note}</p>}
              <div className="actions">
                <button className="btn" onClick={() => speak(t.text, t.to)}><SpeakerHighIcon weight="fill" /> Dengarkan</button>
                <button className="btn" onClick={() => show({ text: t.text, latin: t.latin, lang: t.to })}><ArrowsOutIcon weight="bold" /> Perbesar</button>
              </div>
            </li>
          ))}
        </ol>
        {ai === false && <p className="fine">Mode gratis punya jatah harian sekitar 5.000 karakter. Kalimat pendek dan sederhana memberi hasil terbaik.</p>}
      </section>

      <section className="talk-book">
        <h2>Frasa siap pakai</h2>
        {phrases ? (
          <ul className="phrases">
            {PHRASES.map((label, i) => {
              const [native, latin] = phrases[i];
              return (
                <li key={label}>
                  <button className="phrase" onClick={() => show({ text: native, latin, lang: local })}>
                    <small>{label}</small>
                    <strong lang={local} dir={isRtl(local) ? "rtl" : undefined}>{native}</strong>
                    {latin && <span>{latin}</span>}
                  </button>
                  <button className="icon-btn" onClick={() => speak(native, local)} aria-label={`Dengarkan: ${label}`}><SpeakerHighIcon weight="fill" /></button>
                </li>
              );
            })}
          </ul>
        ) : (
          <>
            <p className="muted">Frasa bahasa {langName(local)} belum ditulis tangan. Ketuk kalimat untuk menerjemahkannya.</p>
            <div className="chips">
              {PHRASES.map((p) => <button key={p} className="chip" disabled={busy || side !== "saya"} onClick={() => send(p)}>{p}</button>)}
            </div>
          </>
        )}
      </section>

      {live && <LiveTalk local={local} onTurn={add} onClose={() => setLive(false)} />}

      <dialog ref={dialog} className="driver" aria-label="Tampilan besar" onClose={() => setBig(null)}>
        <button className="icon-btn" onClick={() => dialog.current?.close()} aria-label="Tutup"><XIcon weight="bold" /></button>
        {big && (
          <>
            <div>
              <p className="driver-name" lang={big.lang} dir={isRtl(big.lang) ? "rtl" : undefined}>{big.text}</p>
              {big.latin && <p className="driver-addr">{big.latin}</p>}
            </div>
            <button className="btn btn-ink" onClick={() => speak(big.text, big.lang)}><SpeakerHighIcon weight="fill" /> Bacakan</button>
          </>
        )}
      </dialog>
    </div>
  );
}
