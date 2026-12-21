"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

type Datos = { punto_venta: string; numero: string; fecha_emision: string; letra: string; cae: string; neto: string; iva: string; percepciones: string; otros_tributos: string; total: string };
const CAMPOS: [keyof Datos, string][] = [["punto_venta", "Punto de venta"], ["numero", "Número"], ["fecha_emision", "Fecha de emisión"], ["letra", "Letra"], ["cae", "CAE"],
  ["neto", "Neto"], ["iva", "IVA"], ["percepciones", "Percepciones"], ["otros_tributos", "Otros tributos"], ["total", "Total"]];

export default function RevisionForm({ id, estado, inicial, dudosos }: { id: string; estado: string; inicial: Datos; dudosos: string[] }) {
  const router = useRouter();
  const [d, setD] = useState(inicial);
  const [motivo, setMotivo] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const editable = ["en_revision", "subida", "validada", "observada"].includes(estado);

  async function enviar(extra: object) {
    setOcupado(true); setMsg(null);
    const num = (s: string) => Number(s.replace(",", "."));
    const datos = { punto_venta: num(d.punto_venta), numero: num(d.numero), fecha_emision: d.fecha_emision, letra: d.letra || null, cae: d.cae || null,
      neto: num(d.neto), iva: num(d.iva), percepciones: num(d.percepciones), otros_tributos: num(d.otros_tributos), total: num(d.total) };
    const r = await fetch(`/api/admin/facturas/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ datos, ...extra }) });
    const j = await r.json().catch(() => ({}));
    setOcupado(false);
    if (!r.ok) return setMsg(j.error ?? "No se pudo guardar.");
    router.push("/admin/facturas?estado=en_revision"); router.refresh();
  }

  return (
    <div>
      <p className="mb-2 text-xs text-gray-500">Los campos en naranja son los que conviene confirmar contra el PDF.</p>
      <div className="grid grid-cols-2 gap-3">
        {CAMPOS.map(([k, label]) => (
          <div key={k}>
            <label className="label" htmlFor={k}>{label}{dudosos.includes(k) && <span className="ml-1 text-orange-600">⚠</span>}</label>
            <input id={k} className={`input ${dudosos.includes(k) ? "!border-orange-500 bg-orange-50" : ""}`} value={d[k]} disabled={!editable}
              type={k === "fecha_emision" ? "date" : "text"} onChange={(e) => setD({ ...d, [k]: e.target.value })} />
          </div>
        ))}
      </div>
      <label className="label mt-3" htmlFor="motivo">Motivo (para observar o rechazar)</label>
      <input id="motivo" className="input" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      {msg && <p role="alert" className="mt-2 text-sm text-red-600">{msg}</p>}
      {editable && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn" disabled={ocupado} onClick={() => enviar({ estado: "aprobada" })}>Confirmar y aprobar</button>
          <button className="btn" disabled={ocupado} onClick={() => enviar({})}>Solo guardar</button>
          <button className="btn" disabled={ocupado} onClick={() => enviar({ estado: "observada", motivo })}>Observar</button>
          <button className="btn" disabled={ocupado} onClick={() => enviar({ estado: "rechazada", motivo })}>Rechazar</button>
        </div>
      )}
    </div>
  );
}
