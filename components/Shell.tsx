"use client";

import { CameraIcon, ChatCircleTextIcon, HandWavingIcon, MapPinIcon, PathIcon, PersonSimpleWalkIcon, SignpostIcon, TranslateIcon, XIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef } from "react";
import { Picker } from "./Picker";
import { useTrip } from "./trip";

const NAV = [
  { href: "/", label: "Beranda", Icon: SignpostIcon },
  { href: "/kamera", label: "Kamera", Icon: CameraIcon },
  { href: "/sekitar", label: "Sekitar", Icon: PersonSimpleWalkIcon },
  { href: "/rute", label: "Rute", Icon: PathIcon },
  { href: "/bicara", label: "Bicara", Icon: TranslateIcon },
  { href: "/budaya", label: "Budaya", Icon: HandWavingIcon },
  { href: "/tanya", label: "Tanya", Icon: ChatCircleTextIcon },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { ready, dest, country } = useTrip();
  const dialog = useRef<HTMLDialogElement>(null);

  if (!ready) return <div className="boot" aria-label="Memuat"><Wordmark /></div>;

  if (!dest) {
    return (
      <main className="welcome">
        <div className="welcome-sign">
          <Wordmark />
          <h1>Mau ke mana hari ini?</h1>
          <p>Tuntun membacakan papan, menunjukkan jalan, dan memberi tahu kebiasaan setempat selama Anda di sana.</p>
        </div>
        <Picker />
      </main>
    );
  }

  return (
    <div className="shell">
      <a className="skip" href="#isi">Langsung ke isi</a>
      <header className="bar">
        <Link href="/" className="wordmark-link" aria-label="Tuntun, beranda"><Wordmark /></Link>
        <nav aria-label="Utama" className="nav">
          {NAV.map(({ href, label, Icon }) => (
            <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>
              <Icon weight="fill" aria-hidden />
              {label}
            </Link>
          ))}
        </nav>
        <button className="where" onClick={() => dialog.current?.showModal()}>
          <MapPinIcon weight="fill" aria-hidden />
          <span><strong>{dest.name}</strong><small>{country?.name ?? dest.cc}</small></span>
          <span className="where-change">Ganti</span>
        </button>
      </header>
      <main id="isi" className="content">{children}</main>
      <dialog ref={dialog} className="sheet" aria-labelledby="ganti">
        <div className="sheet-head">
          <h2 id="ganti">Ganti tujuan</h2>
          <button className="icon-btn" onClick={() => dialog.current?.close()} aria-label="Tutup"><XIcon weight="bold" /></button>
        </div>
        <Picker onDone={() => dialog.current?.close()} />
      </dialog>
    </div>
  );
}

function Wordmark() {
  return (
    <span className="wordmark">
      <svg viewBox="0 0 64 64" aria-hidden><rect width="64" height="64" rx="10" /><path d="M14 27h24V15l16 17-16 17V37H14z" /></svg>
      Tuntun
    </span>
  );
}
