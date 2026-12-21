"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { parseMonto } from "@/lib/pagos-habituales";

export interface Fila { id: string; estado: string; monto: number; monto_pagado: number | null; moneda: string; vence: string; fecha_pago: string | null; factura_id: string | null; empresa: string; concepto: string; proveedor: string | null; sede: string | null; requiere_factura: boolean; revisar: boolean }
const fmt = (n: number, m: string) => new Intl.NumberFormat("es-AR", { style: "currency", currency: m }).format(n);
const fecha = (d: string) => d.split("-").reverse().join("/");

export default function AccionesMes({ filas, periodo, empresaId, hoy, puedeOperar }: { filas: Fila[]; periodo: string; empresaId: string | null; hoy: string; puedeOperar: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [montos, setMontos] = useState<Record<string, string>>({});

  async function llamar(url: string, metodo: string, cuerpo: object) {
    setMsg(null);
    const r = await fetch(url, { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(d.error ?? "No se pudo completar."); return false; }
    router.refresh(); return d;
  }
  const generar = async () => { const d = await llamar("/api/pagos-habituales/generar", "POST", { periodo, empresa_id: empresaId }); if (d) setMsg(`Se generaron ${d.generados} pagos nuevos.`); };
  const num = parseMonto;

  return (
    <div className="card">
      {puedeOperar && <div className="mb-3 flex items-center gap-3"><button className="btn" onClick={generar}>Generar mes</button><span role="status" className="text-sm text-gray-600">{msg}</span></div>}
      {!puedeOperar && msg && <p role="alert" className="mb-2 text-sm text-red-600">{msg}</p>}
      <table className="w-full text-left text-sm">
        <thead className="text-xs uppercase text-gray-500"><tr><th className="py-2">Vence</th><th>Empresa</th><th>Concepto</th><th>Proveedor</th><th>Sede</th><th>Monto</th><th>Factura</th><th>Estado</th><th /></tr></thead>
        <tbody>
          {filas.map((x) => {
            const vencido = x.estado === "pendiente" && x.vence < hoy;
            return (
              <tr key={x.id} className={`border-t ${x.estado !== "pendiente" ? "text-gray-400" : ""}`}>
                <td className={`py-2 ${vencido ? "font-semibold text-red-700" : ""}`}>{fecha(x.vence)}</td>
                <td>{x.empresa}</td><td>{x.concepto}{x.revisar && <span title="Revisar periodicidad/monto" className="ml-1 text-orange-600">⚠</span>}</td><td>{x.proveedor ?? "—"}</td><td>{x.sede ?? "—"}</td>
                <td>{x.estado === "pendiente" && puedeOperar
                  ? <input className="input w-32" inputMode="decimal" aria-label="Monto" value={montos[x.id] ?? String(x.monto).replace(".", ",")} onChange={(e) => setMontos({ ...montos, [x.id]: e.target.value })}
                      onBlur={() => { const n = num(montos[x.id] ?? ""); if (montos[x.id] !== undefined && Number.isFinite(n) && n !== x.monto) llamar(`/api/pagos-programados/${x.id}`, "PATCH", { accion: "monto", monto: n }); }} />
                  : fmt(x.monto_pagado ?? x.monto, x.moneda)}</td>
                <td>{!x.requiere_factura ? "No requiere" : x.factura_id ? "Asociada" : "Falta"}</td>
                <td>{vencido ? "vencido" : x.estado}{x.fecha_pago ? ` ${fecha(x.fecha_pago)}` : ""}</td>
                <td className="space-x-2 whitespace-nowrap">
                  {puedeOperar && x.estado === "pendiente" && <><button className="text-blue-700 underline" onClick={() => llamar(`/api/pagos-programados/${x.id}`, "PATCH", { accion: "pagar", monto: montos[x.id] !== undefined ? num(montos[x.id]) : undefined })}>Pagado</button>
                    <button className="text-gray-600 underline" onClick={() => llamar(`/api/pagos-programados/${x.id}`, "PATCH", { accion: "omitir" })}>Omitir</button></>}
                  {puedeOperar && x.estado !== "pendiente" && <button className="text-gray-600 underline" onClick={() => llamar(`/api/pagos-programados/${x.id}`, "PATCH", { accion: "reabrir" })}>Reabrir</button>}
                </td>
              </tr>
            );
          })}
          {!filas.length && <tr><td colSpan={9} className="py-6 text-center text-gray-500">No hay pagos para este mes. {puedeOperar ? "Usá “Generar mes”." : ""}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
