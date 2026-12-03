"use client";
import { useState } from "react";
import { crearClienteNavegador } from "@/lib/supabase/client";

export default function CambiarPassword() {
  const [pw, setPw] = useState(""); const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 8) return setMsg({ ok: false, t: "La contraseña debe tener al menos 8 caracteres." });
    const { error } = await crearClienteNavegador().auth.updateUser({ password: pw });
    setMsg(error ? { ok: false, t: "No se pudo cambiar la contraseña." } : { ok: true, t: "Contraseña actualizada." }); setPw("");
  }
  return (
    <form onSubmit={guardar} className="mt-6 border-t pt-4">
      <h2 className="font-medium">Cambiar contraseña</h2>
      <label className="label" htmlFor="pw">Nueva contraseña</label>
      <input id="pw" type="password" className="input" value={pw} onChange={(e) => setPw(e.target.value)} />
      {msg && <p role="status" className={`mt-2 text-sm ${msg.ok ? "text-green-700" : "text-red-600"}`}>{msg.t}</p>}
      <button className="btn mt-3">Guardar</button>
    </form>
  );
}
