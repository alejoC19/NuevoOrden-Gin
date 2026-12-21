"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { MESES, PERIODICIDADES, parseMonto } from "@/lib/pagos-habituales";

export interface Habitual { id: string; empresa_id: string; concepto: string; detalle: string | null; proveedor_nombre: string | null; centro_costo: string | null; monto_estimado: number; moneda: string; dia_vencimiento: number; periodicidad: string; mes_base: number | null; requiere_factura: boolean; activo: boolean; revisar: boolean; nota_revision: string | null; empresa_confirmada: boolean; vigente_hasta: string | null }

export default function Catalogo({ items, empresas, puedeEditar }: { items: Habitual[]; empresas: { id: string; nombre: string }[]; puedeEditar: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [filas, setFilas] = useState(items);
  async function guardar(id: string, cambio: Record<string, unknown>) {
    setMsg(null);
    const r = await fetch(`/api/pagos-habituales/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cambio) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(d.error ?? "No se pudo guardar."); router.refresh(); return; }
    setFilas((fs) => fs.map((x) => (x.id === id ? { ...x, ...cambio, ...(cambio.empresa_id ? { empresa_confirmada: true } : {}) } as Habitual : x)));
  }
  return (
    <div className="card overflow-x-auto">
      {msg && <p role="alert" className="mb-2 text-sm text-red-600">{msg}</p>}
      <table className="w-full text-left text-sm">
        <thead className="text-xs uppercase text-gray-500"><tr><th className="py-2">Concepto</th><th>Proveedor / sede</th><th>Empresa</th><th>Monto</th><th>Día</th><th>Periodicidad</th><th>Mes</th><th>Hasta</th><th>Factura</th><th>Activo</th></tr></thead>
        <tbody>
          {filas.map((x) => (
            <tr key={x.id} className="border-t align-top">
              <td className="py-2">{[x.concepto, x.detalle].filter(Boolean).join(" · ")}{x.revisar && <span title={x.nota_revision ?? ""} className="ml-1 text-orange-600">⚠</span>}</td>
              <td>{x.proveedor_nombre ?? "—"}<div className="text-xs text-gray-500">{x.centro_costo}</div></td>
              <td><select className={`input w-44 ${x.empresa_confirmada ? "" : "border-orange-400"}`} aria-label="Empresa" disabled={!puedeEditar} value={x.empresa_id} onChange={(e) => guardar(x.id, { empresa_id: e.target.value })}>{empresas.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select></td>
              <td><input className="input w-32" inputMode="decimal" aria-label="Monto estimado" disabled={!puedeEditar} defaultValue={String(x.monto_estimado).replace(".", ",")}
                    onBlur={(e) => { const n = parseMonto(e.target.value); if (Number.isFinite(n) && n !== x.monto_estimado) guardar(x.id, { monto_estimado: n }); }} /></td>
              <td><input className="input w-16" type="number" min={1} max={31} aria-label="Día de vencimiento" disabled={!puedeEditar} defaultValue={x.dia_vencimiento} onBlur={(e) => { const n = Number(e.target.value); if (n !== x.dia_vencimiento) guardar(x.id, { dia_vencimiento: n }); }} /></td>
              <td><select className="input w-32" aria-label="Periodicidad" disabled={!puedeEditar} value={x.periodicidad} onChange={(e) => guardar(x.id, { periodicidad: e.target.value, mes_base: e.target.value === "mensual" ? null : x.mes_base ?? 1 })}>{PERIODICIDADES.map((p) => <option key={p}>{p}</option>)}</select></td>
              <td>{x.periodicidad !== "mensual" && <select className="input w-32" aria-label="Mes de referencia" disabled={!puedeEditar} value={x.mes_base ?? 1} onChange={(e) => guardar(x.id, { periodicidad: x.periodicidad, mes_base: Number(e.target.value) })}>{MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>}</td>
              <td><input className="input w-36" type="month" aria-label="Vigente hasta" title="Último mes en que se genera (planes con cuotas finitas). Vacío = sin fin." disabled={!puedeEditar} defaultValue={x.vigente_hasta?.slice(0, 7) ?? ""} onBlur={(e) => { const v = e.target.value || null; if (v !== (x.vigente_hasta?.slice(0, 7) ?? null)) guardar(x.id, { vigente_hasta: v }); }} /></td>
              <td><input type="checkbox" aria-label="Requiere factura" disabled={!puedeEditar} checked={x.requiere_factura} onChange={(e) => guardar(x.id, { requiere_factura: e.target.checked })} /></td>
              <td><input type="checkbox" aria-label="Activo" disabled={!puedeEditar} checked={x.activo} onChange={(e) => guardar(x.id, { activo: e.target.checked })} /></td>
            </tr>
          ))}
          {!filas.length && <tr><td colSpan={10} className="py-6 text-center text-gray-500">No hay pagos habituales con ese filtro.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
