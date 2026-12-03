"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { TRANSICIONES, REQUIERE_MOTIVO } from "@/lib/flujo";

const COLOR: Record<string, string> = {
  subida: "bg-gray-500", validada: "bg-blue-600", observada: "bg-amber-600", rechazada: "bg-red-600",
  aprobada: "bg-emerald-600", programada: "bg-teal-600", pagada: "bg-emerald-800",
};

export default function Acciones({ id, estado, motivo, concepto, centroCosto }: { id: string; estado: string; motivo: string | null; concepto: string | null; centroCosto: string | null }) {
  const router = useRouter();
  const [c, setC] = useState(concepto ?? "");
  const [cc, setCc] = useState(centroCosto ?? "");
  const [m, setM] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function enviar(body: object) {
    setOcupado(true); setMsg(null);
    const r = await fetch(`/api/admin/facturas/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setOcupado(false);
    if (!r.ok) return setMsg(j.error ?? "No se pudo guardar.");
    setM(""); router.refresh();
  }
  const posibles = TRANSICIONES[estado] ?? [];
  const pideMotivo = posibles.some((e) => REQUIERE_MOTIVO.includes(e));

  return (
    <div className="space-y-2">
      <span className={`rounded-full px-2 py-0.5 text-xs text-white ${COLOR[estado]}`}>{estado}</span>
      {motivo && <div className="text-xs text-amber-700">Motivo: {motivo}</div>}
      <div className="flex gap-1">
        <input className="input w-20 !py-1 text-xs" placeholder="Concepto" aria-label="Concepto" value={c} onChange={(e) => setC(e.target.value)} />
        <input className="input w-28 !py-1 text-xs" placeholder="Centro de costo" aria-label="Centro de costo" value={cc} onChange={(e) => setCc(e.target.value)} />
        <button className="btn !py-1 text-xs" disabled={ocupado} onClick={() => enviar({ concepto: c, centro_costo: cc })}>Guardar</button>
      </div>
      {posibles.length > 0 && (
        <>
          {pideMotivo && <input className="input !py-1 text-xs" placeholder="Motivo (para observar o rechazar)" aria-label="Motivo" value={m} onChange={(e) => setM(e.target.value)} />}
          <div className="flex flex-wrap gap-1">
            {posibles.map((e) => <button key={e} className="btn !py-1 text-xs" disabled={ocupado} onClick={() => enviar({ estado: e, motivo: m })}>{e === "aprobada" ? "Aprobar" : e === "observada" ? "Observar" : "Rechazar"}</button>)}
          </div>
        </>
      )}
      {msg && <p role="alert" className="text-xs text-red-600">{msg}</p>}
    </div>
  );
}
