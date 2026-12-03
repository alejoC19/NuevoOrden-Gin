"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { crearClienteNavegador } from "@/lib/supabase/client";

export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);

  async function ingresar(e: React.FormEvent) {
    e.preventDefault();
    setCargando(true); setError("");
    const { error } = await crearClienteNavegador().auth.signInWithPassword({ email, password });
    setCargando(false);
    if (error) return setError("Email o contraseña incorrectos.");
    router.replace("/facturas"); router.refresh();
  }

  return (
    <main className="mx-auto mt-24 max-w-sm">
      <form onSubmit={ingresar} className="card" aria-label="Ingresar">
        <h1 className="mb-2 text-xl font-semibold">Portal de Proveedores</h1>
        <p className="text-sm text-gray-500">Ingresá con el email con el que te invitamos.</p>
        <label className="label" htmlFor="email">Email</label>
        <input id="email" type="email" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
        <label className="label" htmlFor="password">Contraseña</label>
        <input id="password" type="password" required className="input" value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
        <button className="btn mt-4 w-full" disabled={cargando}>{cargando ? "Ingresando…" : "Ingresar"}</button>
      </form>
    </main>
  );
}
