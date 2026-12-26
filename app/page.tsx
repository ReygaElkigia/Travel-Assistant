"use client";

import { ArrowRightIcon, CameraIcon, ChatCircleTextIcon, HandWavingIcon, PathIcon, PersonSimpleWalkIcon, PhoneIcon, SpeakerHighIcon, TranslateIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useTrip } from "@/components/trip";
import { isRtl } from "@/lib/countries";
import { CATEGORIES, getNow, getRate, type Now } from "@/lib/geo";
import { PHRASEBOOK } from "@/lib/phrases";
import { speak } from "@/lib/translate";

const BOARD = [
  { href: "/kamera", label: "Baca tulisan asing", hint: "Arahkan kamera ke papan, menu, atau label", Icon: CameraIcon },
  { href: "/sekitar", label: "Lihat sekitar", hint: "Peta 3D: air minum, toilet, mushola, dan lainnya", Icon: PersonSimpleWalkIcon },
  { href: "/rute", label: "Cari jalan", hint: "Rute ke mana saja dan alamat untuk sopir", Icon: PathIcon },
  { href: "/bicara", label: "Bicara dengan orang sini", hint: "Terjemahan dua arah dengan suara", Icon: TranslateIcon },
  { href: "/budaya", label: "Kebiasaan setempat", hint: "Yang sopan, yang dilarang, dan soal tip", Icon: HandWavingIcon },
  { href: "/tanya", label: "Tanya pemandu", hint: "Apa pun tentang tempat ini", Icon: ChatCircleTextIcon },
];

export default function Home() {
  const { dest, country, lang } = useTrip();
  const hello = PHRASEBOOK[lang]?.[0];
  return (
    <div className="home">
      <div className="home-main">
        <section className="sign">
          <p className="sign-kicker">{dest!.here ? "Anda berada di" : "Tujuan Anda"}</p>
          <h1>{dest!.name}</h1>
          {dest!.local && dest!.local !== dest!.name && <p className="sign-local" lang={lang}>{dest!.local}</p>}
          <Conditions key={dest!.id} />
        </section>
        <nav className="board" aria-label="Bantuan pemandu">
          {BOARD.map(({ href, label, hint, Icon }) => (
            <Link key={href} href={href}>
              <span className="picto"><Icon weight="fill" aria-hidden /></span>
              <span><strong>{label}</strong><small>{hint}</small></span>
              <ArrowRightIcon weight="bold" aria-hidden />
            </Link>
          ))}
        </nav>
      </div>

      <div className="home-side">
        {hello && lang !== "id" && (
          <section className="block hello">
            <h2>Sapaan pertama</h2>
            <p className="hello-word" lang={lang} dir={isRtl(lang) ? "rtl" : undefined}>{hello[0]}</p>
            <div className="hello-row">
              {hello[1] && <span>{hello[1]}</span>}
              <button className="btn" onClick={() => speak(hello[0], lang)}><SpeakerHighIcon weight="fill" /> Dengarkan</button>
            </div>
          </section>
        )}

        <section className="block">
          <h2>Cari di sekitar</h2>
          <div className="chips">
            {CATEGORIES.map((c) => <Link key={c.id} className="chip" href={`/rute?cari=${c.id}`}>{c.label}</Link>)}
          </div>
        </section>

        {country?.guide && (
          <section className="block">
            <h2>Sebelum melangkah</h2>
            <ul className="tips">
              {[country.guide.donts[0], country.guide.dos[0], country.guide.tipping].map((t) => <li key={t}>{t}</li>)}
            </ul>
            <Link className="more" href="/budaya">Semua kebiasaan di {country.name} <ArrowRightIcon weight="bold" /></Link>
          </section>
        )}

        {country && country.currency !== "IDR" && <Money key={country.currency} currency={country.currency} />}

        {country?.emergency && (
          <section className="block">
            <h2>Nomor darurat</h2>
            <div className="calls">
              {country.emergency.map((e) => (
                <a key={e.number} href={`tel:${e.number}`}><PhoneIcon weight="fill" aria-hidden /><strong>{e.number}</strong><span>{e.label}</span></a>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

function Conditions() {
  const { dest } = useTrip();
  const [now, setNow] = useState<Now | null>(null);
  const [failed, setFailed] = useState(false);
  const [, tick] = useState(0);

  useEffect(() => {
    let on = true;
    getNow(dest!).then((n) => on && setNow(n), () => on && setFailed(true));
    const t = setInterval(() => tick((n) => n + 1), 20_000);
    return () => {
      on = false;
      clearInterval(t);
    };
  }, [dest]);

  if (failed) return <p className="sign-facts"><span>Cuaca dan jam setempat belum bisa dimuat</span></p>;
  const time = now && new Date().toLocaleTimeString("id-ID", { timeZone: now.tz, hour: "2-digit", minute: "2-digit" });
  return (
    <dl className="sign-facts" aria-busy={!now}>
      <div><dt>Jam setempat</dt><dd>{time ?? "--.--"}</dd></div>
      <div><dt>{now?.sky || "Cuaca"}</dt><dd>{now ? `${now.temp}°C` : "--"}</dd></div>
      <div><dt>Peluang hujan</dt><dd>{now?.rain != null ? `${now.rain}%` : "--"}</dd></div>
    </dl>
  );
}

const nf = (n: number, d = 0) => n.toLocaleString("id-ID", { maximumFractionDigits: d });

function Money({ currency }: { currency: string }) {
  const [rate, setRate] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [amount, setAmount] = useState("");

  useEffect(() => {
    let on = true;
    getRate(currency).then((r) => on && setRate(r), (e) => on && setError(e.message));
    return () => { on = false; };
  }, [currency]);

  // Contoh awal dibulatkan ke pecahan yang bernilai sekitar seratus ribu rupiah.
  const sample = rate ? 10 ** Math.round(Math.log10(100_000 / rate)) : 0;
  const value = amount === "" ? sample : Number(amount);

  return (
    <section className="block">
      <h2>Berapa rupiah?</h2>
      {error ? <p className="notice notice-bad">{error}</p> : (
        <div className="money">
          <label>
            <span>{currency}</span>
            <input type="number" inputMode="decimal" min="0" value={amount} placeholder={sample ? String(sample) : ""} onChange={(e) => setAmount(e.target.value)} />
          </label>
          <output>{rate ? `Rp${nf(value * rate)}` : "Memuat kurs"}</output>
        </div>
      )}
      <p className="fine">Kurs harian dari <a href="https://www.exchangerate-api.com" rel="noreferrer" target="_blank">ExchangeRate-API</a>. Tempat penukaran memakai kurs sendiri.</p>
    </section>
  );
}
