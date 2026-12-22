"use client";

import { DeviceRotateIcon, MicrophoneIcon, SpeakerHighIcon, SpinnerGapIcon, StopIcon, XIcon } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { isRtl, langName } from "@/lib/countries";
import type { Translation } from "@/lib/types";
import { useConversation, type Side } from "@/lib/useConversation";

/** Petunjuk untuk lawan bicara: ketuk untuk bicara, silakan bicara, ponsel ini menerjemahkan. */
const CUES: Record<string, [string, string, string]> = {
  id: ["Ketuk untuk bicara", "Silakan bicara", "Pertanyaan mereka muncul di sini dalam bahasa Indonesia."],
  en: ["Tap to speak", "Please speak", "This phone translates our conversation."],
  ja: ["タップして話す", "お話しください", "このスマートフォンが会話を通訳します。"],
  ko: ["눌러서 말하기", "말씀하세요", "이 휴대폰이 대화를 통역합니다."],
  zh: ["点按说话", "请讲话", "这部手机会翻译我们的对话。"],
  "zh-TW": ["點按說話", "請說話", "這支手機會翻譯我們的對話。"],
  th: ["แตะเพื่อพูด", "เชิญพูดได้เลย", "โทรศัพท์เครื่องนี้จะแปลบทสนทนาของเรา"],
  vi: ["Chạm để nói", "Mời bạn nói", "Điện thoại này sẽ dịch cuộc trò chuyện của chúng ta."],
  ms: ["Ketik untuk bercakap", "Sila bercakap", "Telefon ini menterjemah perbualan kita."],
  ar: ["اضغط للتحدث", "تفضل بالتحدث", "هذا الهاتف يترجم محادثتنا."],
  tr: ["Konuşmak için dokunun", "Buyurun, konuşun", "Bu telefon konuşmamızı çeviriyor."],
  fr: ["Touchez pour parler", "Parlez, je vous en prie", "Ce téléphone traduit notre conversation."],
};

type Props = {
  local: string;
  onTurn: (t: Translation & { source: string; from: string; to: string }) => void;
  onClose: () => void;
};

export function LiveTalk({ local, onTurn, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [flipped, setFlipped] = useState(false);
  const [readToMe, setReadToMe] = useState(false);
  const talk = useConversation({ local, readToMe, onTurn });

  useEffect(() => {
    dialog.current?.showModal();
    // Layar tidak boleh mati di tengah percakapan. Kalau tidak didukung, abaikan.
    let lock: { release(): Promise<void> } | undefined;
    let gone = false;
    navigator.wakeLock?.request("screen").then((l) => { if (gone) void l.release(); else lock = l; }, () => {});
    return () => { gone = true; void lock?.release().catch(() => {}); };
  }, []);

  const half = (side: Side) => {
    const lang = side === "saya" ? "id" : local;
    const cueLang = CUES[lang] ? lang : "en";
    const [tap, go, intro] = CUES[cueLang];
    const mine = talk.speaker === side && talk.phase !== "jeda";
    const listening = mine && talk.phase === "dengar";
    const working = mine && talk.phase === "terjemah";
    const heard = talk.heard[side];
    const said = talk.said[side];
    return (
      <section className="live-half" data-side={side} data-on={listening || undefined} aria-label={side === "saya" ? "Bagian Anda" : `Bagian orang setempat, bahasa ${langName(local)}`}>
        <div className="live-text" lang={lang} dir={isRtl(lang) ? "rtl" : undefined}>
          {heard && <p className={said ? "live-heard live-small" : "live-heard"} aria-live="polite">{heard}</p>}
          {said && <p className="live-said">{said}</p>}
          {!heard && !said && <p className="live-intro" lang={cueLang}>{intro}</p>}
        </div>
        <button className="live-mic" aria-pressed={listening} onClick={() => (listening ? talk.pause() : void talk.start(side))}>
          {working ? <SpinnerGapIcon className="spin" weight="bold" /> : listening ? <StopIcon weight="fill" /> : <MicrophoneIcon weight="fill" />}
          <span lang={cueLang} dir={isRtl(cueLang) ? "rtl" : undefined}>{listening ? go : tap}</span>
        </button>
      </section>
    );
  };

  return (
    <dialog ref={dialog} className="live" aria-label="Percakapan langsung" data-flipped={flipped || undefined} onClose={() => { talk.reset(); onClose(); }}>
      {half("mereka")}
      <div className="live-bar">
        <button onClick={() => dialog.current?.close()}><XIcon weight="bold" /> Selesai</button>
        <button aria-pressed={flipped} onClick={() => setFlipped(!flipped)}><DeviceRotateIcon weight="fill" /> Balik atas</button>
        <button aria-pressed={readToMe} onClick={() => setReadToMe(!readToMe)}><SpeakerHighIcon weight="fill" /> Bacakan</button>
      </div>
      {talk.message && <p className="live-msg" role="alert">{talk.message}</p>}
      {half("saya")}
    </dialog>
  );
}
