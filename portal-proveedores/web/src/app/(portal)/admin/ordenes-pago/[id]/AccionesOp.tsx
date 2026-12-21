"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { MEDIOS_PAGO } from "@/lib/op";

export default function AccionesOp({ id, estado, saldo, puedeOperar }: { id: string; estado: string; saldo: number; puedeOperar: boolean }) {
  const router = useRouter();
  const hoy = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });
  const [fecha, setFecha] = useState(hoy);
  const [monto, setMonto] = useState(saldo > 0 ? saldo.toFixed(2) : "");
  const [medio, setMedio] = useState("transferencia");
  const [ref, setRef] = useState("");
  const [motivo, setMotivo] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  if (!puedeOperar) return <p className="mt-4 text-sm text-gray-500">Tu rol solo permite ver esta orden de pago.</p>;

  async function enviar(accion: string, cuerpo: object = {}) {
    setOcupado(true); setMsg(null);
    const r = await fetch(`/api/ordenes-pago/${id}/${accion}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
    const d = await r.json().catch(() => ({}));
    setOcupado(false);
    if (!r.ok) return setMsg(d.error ?? "No se pudo completar.");
    router.refresh();
  }
  const puedeAnular = !["pagada", "anulada"].includes(estado);
  return (
    <div className="mt-5 space-y-4 border-t pt-4">
      {["propuesta", "emitida"].includes(estado) && <button className="btn" disabled={ocupado} onClick={() => enviar("aprobar")}>Aprobar OP</button>}
      {estado === "aprobada" && (
        <div className="flex flex-wrap items-center gap-2"><label className="label" htmlFor="fprog">Fecha de pago</label>
          <input id="fprog" type="date" className="input w-44" value={fecha} onChange={(e) => setFecha(e.target.value)} />
          <button className="btn" disabled={ocupado} onClick={() => enviar("programar", { fecha })}>Programar</button></div>
      )}
      {["aprobada", "programada"].includes(estado) && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <div><label className="label" htmlFor="fpago">Fecha del pago</label><input id="fpago" type="date" className="input" value={fecha} onChange={(e) => setFecha(e.target.value)} /></div>
          <div><label className="label" htmlFor="monto">Monto</label><input id="monto" inputMode="decimal" className="input" value={monto} onChange={(e) => setMonto(e.target.value)} /></div>
          <div><label className="label" htmlFor="medio">Medio</label><select id="medio" className="input" value={medio} onChange={(e) => setMedio(e.target.value)}>{MEDIOS_PAGO.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></div>
          <div><label className="label" htmlFor="ref">Referencia</label><input id="ref" className="input" value={ref} onChange={(e) => setRef(e.target.value)} /></div>
          <div className="flex items-end"><button className="btn" disabled={ocupado} onClick={() => enviar("pago", { fecha, monto, medio, referencia: ref })}>Registrar pago</button></div>
        </div>
      )}
      {puedeAnular && (
        <div className="flex flex-wrap items-center gap-2"><input className="input w-72" placeholder="Motivo de la anulación" aria-label="Motivo de la anulación" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          <button className="btn" disabled={ocupado} onClick={() => enviar("anular", { motivo })}>Anular OP</button></div>
      )}
      {msg && <p role="alert" className="text-sm text-red-600">{msg}</p>}
    </div>
  );
}
