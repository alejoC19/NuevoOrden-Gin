"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { crearClienteNavegador } from "@/lib/supabase/client";

export default function CrearPassword() {
  const router = useRouter();
  const [pw, setPw] = useState(""); const [pw2, setPw2] = useState(""); const [error, setError] = useState("");
  async function guardar(e: React.FormEvent) {
    e.preventDefault(); setError("");
    if (pw.length < 8) return setError("La contraseña debe tener al menos 8 caracteres.");
    if (pw !== pw2) return setError("Las contraseñas no coinciden.");
    const { error } = await crearClienteNavegador().auth.updateUser({ password: pw });
    if (error) return setError("No se pudo guardar la contraseña. Pedí una nueva invitación.");
    router.replace("/facturas"); router.refresh();
  }
  return (
    <main className="mx-auto mt-24 max-w-sm">
      <form onSubmit={guardar} className="card" aria-label="Crear contraseña">
        <h1 className="mb-2 text-xl font-semibold">Creá tu contraseña</h1>
        <p className="text-sm text-gray-500">Con esta contraseña vas a ingresar al portal para subir tus facturas.</p>
        <label className="label" htmlFor="pw">Contraseña</label>
        <input id="pw" type="password" className="input" value={pw} onChange={(e) => setPw(e.target.value)} />
        <label className="label" htmlFor="pw2">Repetir contraseña</label>
        <input id="pw2" type="password" className="input" value={pw2} onChange={(e) => setPw2(e.target.value)} />
        {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
        <button className="btn mt-4 w-full">Guardar y entrar</button>
      </form>
    </main>
  );
}
