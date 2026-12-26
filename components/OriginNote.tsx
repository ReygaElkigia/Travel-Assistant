"use client";

import { useState } from "react";
import { useTrip } from "./trip";

export function OriginNote() {
  const { dest, me, nearDest, locate } = useTrip();
  const [msg, setMsg] = useState("");
  if (nearDest) return <p className="origin"><span className="origin-dot" /> Dari posisi Anda sekarang</p>;
  return (
    <div className="origin">
      <span className="origin-dot origin-off" />
      <span>{msg || (me ? `Dari pusat ${dest!.name}, karena Anda belum berada di sana` : `Dari pusat ${dest!.name}`)}</span>
      {!me && <button className="link" onClick={() => locate().catch((e) => setMsg(e.message))}>Pakai posisi saya</button>}
    </div>
  );
}
