"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function AccionesCorreo({ id, estado, adjuntos }: { id: string; estado: string; adjuntos: { nombre: string; path: string }[] }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  async function llamar(cuerpo: object) {
    setMsg(null);
    const r = await fetch(`/api/admin/correos/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return setMsg(d.error ?? "No se pudo completar.");
    if (d.url) window.open(d.url, "_blank"); else router.refresh();
  }
  return (
    <div className="mt-1 flex flex-wrap items-center gap-3">
      {adjuntos.map((a) => <button key={a.path} className="text-blue-700 underline" onClick={() => llamar({ accion: "ver", path: a.path })}>{a.nombre}</button>)}
      {estado === "pendiente" && <><button className="underline" onClick={() => llamar({ accion: "resuelto" })}>Marcar resuelto</button><button className="text-gray-600 underline" onClick={() => llamar({ accion: "descartar" })}>Descartar</button></>}
      {msg && <span role="alert" className="text-red-600">{msg}</span>}
    </div>
  );
}
