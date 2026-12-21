"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export interface Grupo { empresa_id: string; proveedor_id: string; empresa: string; proveedor: string; cuit: string; facturas: { id: string; etiqueta: string; total: number; moneda: string; vence: string | null; nc: boolean }[] }
const fmt = (n: number, m = "ARS") => new Intl.NumberFormat("es-AR", { style: "currency", currency: m }).format(n);

export default function NuevaOp({ grupos, puedeOperar }: { grupos: Grupo[]; puedeOperar: boolean }) {
  const router = useRouter();
  const [sel, setSel] = useState<Record<string, Set<string>>>({});
  const [fecha, setFecha] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<Record<string, string>>({});
  const clave = (g: Grupo) => g.empresa_id + "|" + g.proveedor_id;
  const elegidas = (g: Grupo) => sel[clave(g)] ?? new Set<string>();
  const total = (g: Grupo) => g.facturas.filter((x) => elegidas(g).has(x.id)).reduce((a, x) => a + (x.nc ? -x.total : x.total), 0);
  const alternar = (g: Grupo, id: string) => { const s = new Set(elegidas(g)); s.has(id) ? s.delete(id) : s.add(id); setSel({ ...sel, [clave(g)]: s }); };

  async function crear(g: Grupo) {
    setMsg((m) => ({ ...m, [clave(g)]: "Creando…" }));
    const r = await fetch("/api/ordenes-pago", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ empresa_id: g.empresa_id, proveedor_id: g.proveedor_id, facturas: [...elegidas(g)], fecha: fecha[clave(g)] || undefined }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return setMsg((m) => ({ ...m, [clave(g)]: d.error ?? "No se pudo crear la OP." }));
    router.push(`/admin/ordenes-pago/${d.id}`); router.refresh();
  }

  return (
    <div className="card">
      <h2 className="mb-1 text-base font-semibold">Facturas aprobadas, sin orden de pago</h2>
      <p className="mb-4 text-sm text-gray-500">Elegí las facturas de un proveedor y creá la OP. Una OP es de un solo proveedor y una sola empresa.</p>
      {grupos.map((g) => (
        <fieldset key={clave(g)} className="mb-4 rounded border p-3">
          <legend className="px-1 text-sm font-medium">{g.proveedor} ({g.cuit}) → {g.empresa}</legend>
          {g.facturas.map((x) => (
            <label key={x.id} className="flex items-center gap-3 py-1 text-sm">
              <input type="checkbox" disabled={!puedeOperar} checked={elegidas(g).has(x.id)} onChange={() => alternar(g, x.id)} />
              <span className="w-40">{x.etiqueta}</span><span className="w-36">{x.nc ? "−" : ""}{fmt(x.total, x.moneda)}</span>
              <span className="text-gray-500">vence {x.vence ? x.vence.split("-").reverse().join("/") : "—"}</span>
            </label>
          ))}
          {puedeOperar && (
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <span className="text-sm">Total: <b>{fmt(total(g))}</b></span>
              <input type="date" className="input w-44" aria-label="Fecha de pago prevista" value={fecha[clave(g)] ?? ""} onChange={(e) => setFecha({ ...fecha, [clave(g)]: e.target.value })} />
              <button className="btn" disabled={!elegidas(g).size} onClick={() => crear(g)}>Crear orden de pago</button>
              <span role="status" className="text-xs text-red-600">{msg[clave(g)]}</span>
            </div>
          )}
        </fieldset>
      ))}
      {!grupos.length && <p className="text-sm text-gray-500">No hay facturas aprobadas pendientes de orden de pago.</p>}
    </div>
  );
}
