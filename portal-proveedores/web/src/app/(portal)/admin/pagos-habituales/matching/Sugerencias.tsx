"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export interface Item { id: string; empresa: string; concepto: string; proveedor: string | null; sede: string | null; monto: number; moneda: string; vence: string;
  sugerencias: { id: string; proveedor: string; etiqueta: string; total: number; vence: string | null; estado: string; score: number; motivos: string[] }[] }
const fmt = (n: number, m: string) => new Intl.NumberFormat("es-AR", { style: "currency", currency: m }).format(n);
const fecha = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");

export default function Sugerencias({ items, puedeOperar }: { items: Item[]; puedeOperar: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  async function confirmar(pago: string, factura: string) {
    setMsg(null);
    const r = await fetch("/api/pagos-programados/vincular", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pago_id: pago, factura_id: factura }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return setMsg(d.error ?? "No se pudo vincular.");
    router.refresh();
  }
  return (
    <div className="card">
      {msg && <p role="alert" className="mb-2 text-sm text-red-600">{msg}</p>}
      {items.map((x) => (
        <div key={x.id} className="border-t py-3 first:border-t-0">
          <div className="text-sm"><b>{x.concepto}</b> · {x.proveedor ?? "sin proveedor"} · {x.sede ?? "—"} · {x.empresa} · {fmt(x.monto, x.moneda)} · vence {fecha(x.vence)}</div>
          {x.sugerencias.length ? (
            <ul className="mt-1 space-y-1 text-sm">
              {x.sugerencias.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-3 rounded bg-gray-50 px-2 py-1">
                  <span className="w-12 font-semibold">{s.score}%</span><span>{s.proveedor} · {s.etiqueta} · {fmt(s.total, x.moneda)} · vence {fecha(s.vence)} · {s.estado}</span>
                  <span className="text-xs text-gray-500">{s.motivos.join(", ")}</span>
                  {puedeOperar && <button className="ml-auto text-blue-700 underline" onClick={() => confirmar(x.id, s.id)}>Confirmar</button>}
                </li>
              ))}
            </ul>
          ) : <p className="mt-1 text-xs text-gray-500">Sin facturas candidatas todavía.</p>}
        </div>
      ))}
      {!items.length && <p className="text-sm text-gray-500">No hay pagos pendientes que requieran factura.</p>}
    </div>
  );
}
