"use client";

import { CheckIcon, PhoneIcon, ProhibitIcon } from "@/components/icons";
import { Go } from "@/components/Go";
import { useEffect, useState } from "react";
import { useTrip } from "@/components/trip";
import type { Guide } from "@/lib/countries";
import { hasAi, post } from "@/lib/translate";

const TOPICS: [keyof Guide, string][] = [
  ["food", "Makan dan halal"], ["tipping", "Tip"], ["transport", "Transportasi"], ["worship", "Tempat ibadah"],
];

export default function BudayaPage() {
  const { dest, country } = useTrip();
  return (
    <div className="culture" key={country?.code}>
      <header>
        <h1>Kebiasaan di {country?.name ?? dest!.name}</h1>
      </header>
      {country?.guide ? <GuideView guide={country.guide} /> : <Generated />}
      <aside className="culture-side">
        <h2>Nomor darurat</h2>
        {country?.emergency ? (
          <div className="calls">
            {country.emergency.map((e) => (
              <a key={e.number} href={`tel:${e.number}`}><PhoneIcon weight="fill" aria-hidden /><strong>{e.number}</strong><span>{e.label}</span></a>
            ))}
          </div>
        ) : (
          <p>Nomor untuk negara ini belum kami periksa. Coba 112, yang berlaku di jaringan seluler banyak negara, dan catat nomor setempat dari hotel.</p>
        )}
        <p className="fine">Butuh bantuan KBRI atau KJRI? Kontaknya ada di <a href="https://peduliwni.kemlu.go.id" target="_blank" rel="noreferrer">Portal Peduli WNI</a>.</p>
      </aside>
    </div>
  );
}

function GuideView({ guide, note }: { guide: Guide; note?: string }) {
  return (
    <div className="culture-main">
      <section>
        <h2><span className="mark mark-do"><CheckIcon weight="bold" aria-hidden /></span> Lakukan</h2>
        <ul className="rules">{guide.dos.map((t) => <li key={t}>{t}</li>)}</ul>
      </section>
      <section>
        <h2><span className="mark mark-dont"><ProhibitIcon weight="bold" aria-hidden /></span> Hindari</h2>
        <ul className="rules">{guide.donts.map((t) => <li key={t}>{t}</li>)}</ul>
      </section>
      <dl className="topics">
        {TOPICS.map(([k, label]) => <div key={k}><dt>{label}</dt><dd>{guide[k]}</dd></div>)}
      </dl>
      {note && <p className="fine">{note}</p>}
    </div>
  );
}

function Generated() {
  const { country } = useTrip();
  const [guide, setGuide] = useState<Guide | null>(null);
  const [state, setState] = useState<"memuat" | "tanpa-ai" | "gagal">("memuat");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let on = true;
    setState("memuat");
    void (async () => {
      if (!country || !(await hasAi())) return on && setState("tanpa-ai");
      try {
        const g = await post<Guide>("/api/guide", { cc: country.code });
        if (on) setGuide(g);
      } catch (e) {
        if (!on) return;
        setError((e as Error).message);
        setState("gagal");
      }
    })();
    return () => { on = false; };
  }, [country, attempt]);

  if (guide) return <GuideView guide={guide} note="Disusun oleh AI dan bisa keliru. Pastikan hal penting ke sumber resmi." />;
  return (
    <div className="culture-main">
      {state === "memuat" && <p className="progress">Menyusun panduan…</p>}
      {state === "gagal" && (
        <div className="notice notice-bad"><p>{error}</p><button className="btn" onClick={() => setAttempt((n) => n + 1)}>Coba lagi</button></div>
      )}
      {state === "tanpa-ai" && (
        <div className="notice">
          <p>Panduan untuk negara ini belum tersedia. Kamera, rute, dan terjemahan tetap bisa dipakai di sini.</p>
          <Go className="btn" href="/bicara">Buka Bicara</Go>
        </div>
      )}
    </div>
  );
}
