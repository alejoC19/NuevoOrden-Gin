"use client";
import { useState } from "react";

type Empresa = { id: string; nombre: string; cuit: string | null; codigo_bejerman: string | null; activa: boolean; monto_aprobacion_admin: number | null; email_ingreso: string | null; sistema_contable: string };

export default function EditorEmpresas({ empresas, puedeEditar }: { empresas: Empresa[]; puedeEditar: boolean }) {
  const [filas, setFilas] = useState(empresas);
  const [msg, setMsg] = useState<Record<string, string>>({});
  const cambiar = (id: string, c: Partial<Empresa>) => setFilas((f) => f.map((e) => (e.id === id ? { ...e, ...c } : e)));

  async function guardar(e: Empresa) {
    setMsg((m) => ({ ...m, [e.id]: "Guardando…" }));
    const r = await fetch("/api/admin/empresas", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(e) });
    const d = await r.json().catch(() => ({}));
    setMsg((m) => ({ ...m, [e.id]: r.ok ? "Guardado ✓" : d.error ?? "No se pudo guardar." }));
  }

  return (
    <div className="card">
      <h1 className="mb-4 text-lg font-semibold">Empresas</h1>
      <table className="w-full text-left text-sm">
        <thead className="text-xs uppercase text-gray-500"><tr><th className="py-2">Empresa</th><th>CUIT</th><th>Código Bejerman</th><th>Tope del aprobador ($)</th><th>Mail de facturas</th><th>Sistema contable</th><th>Activa</th><th /></tr></thead>
        <tbody>
          {filas.map((e) => (
            <tr key={e.id} className="border-t align-top">
              <td className="py-2 font-medium">{e.nombre}</td>
              <td><input className="input w-36" inputMode="numeric" maxLength={11} placeholder="11 dígitos" value={e.cuit ?? ""} disabled={!puedeEditar} aria-label={`CUIT de ${e.nombre}`} onChange={(ev) => cambiar(e.id, { cuit: ev.target.value.replace(/\D/g, "") || null })} /></td>
              <td><input className="input w-32" value={e.codigo_bejerman ?? ""} disabled={!puedeEditar} aria-label={`Código Bejerman de ${e.nombre}`} onChange={(ev) => cambiar(e.id, { codigo_bejerman: ev.target.value.trim() || null })} /></td>
              <td><input className="input w-36" inputMode="decimal" placeholder="sin tope" value={e.monto_aprobacion_admin ?? ""} disabled={!puedeEditar} aria-label={`Tope de aprobación de ${e.nombre}`} onChange={(ev) => cambiar(e.id, { monto_aprobacion_admin: ev.target.value === "" ? null : Number(ev.target.value.replace(",", ".")) })} /></td>
              <td><input className="input w-52" type="email" placeholder="facturas@…" value={e.email_ingreso ?? ""} disabled={!puedeEditar} aria-label={`Mail de ingreso de ${e.nombre}`} onChange={(ev) => cambiar(e.id, { email_ingreso: ev.target.value.trim().toLowerCase() || null })} /></td>
              <td><select className="input w-32" value={e.sistema_contable} disabled={!puedeEditar} aria-label={`Sistema contable de ${e.nombre}`} onChange={(ev) => cambiar(e.id, { sistema_contable: ev.target.value })}><option value="bejerman">Bejerman</option><option value="generico">Genérico</option></select></td>
              <td><input type="checkbox" checked={e.activa} disabled={!puedeEditar} aria-label={`${e.nombre} activa`} onChange={(ev) => cambiar(e.id, { activa: ev.target.checked })} /></td>
              <td>{puedeEditar && <button className="btn" onClick={() => guardar(e)}>Guardar</button>}<span role="status" className="ml-2 text-xs text-gray-500">{msg[e.id]}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
      {!puedeEditar && <p className="mt-3 text-xs text-gray-500">Solo un administrador puede editar las empresas.</p>}
    </div>
  );
}
