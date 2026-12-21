"use client";
import { useState } from "react";
import Link from "next/link";

export default function GenerarReporte({ empresas, mesInicial, puedeOperar }: { empresas: { id: string; nombre: string; sistema_contable: string }[]; mesInicial: string; puedeOperar: boolean }) {
  const [empresa, setEmpresa] = useState(empresas[0]?.id ?? "");
  const [mes, setMes] = useState(mesInicial);
  const [msg, setMsg] = useState<string | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const sistema = empresas.find((e) => e.id === empresa)?.sistema_contable;

  async function generar() {
    setOcupado(true); setMsg(null); setUrl(null);
    const r = await fetch("/api/admin/reportes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ empresa_id: empresa, periodo: mes }) });
    const d = await r.json().catch(() => ({}));
    setOcupado(false);
    if (!r.ok) return setMsg(d.error ?? "No se pudo generar el reporte.");
    setUrl(d.url); setMsg(`Listo: ${d.comprobantes} comprobantes y ${d.pagos} pagos habituales.`);
  }
  return (
    <div className="card">
      <h1 className="mb-1 text-lg font-semibold">Reportes y exportación contable</h1>
      <p className="mb-4 text-sm text-gray-500">El Excel mensual se arma desde la base de datos (Resumen, Facturas y Pagos habituales) y queda guardado; el link dura 10 minutos.</p>
      <div className="flex flex-wrap items-end gap-3">
        <div><label className="label" htmlFor="emp">Empresa</label><select id="emp" className="input w-60" value={empresa} onChange={(e) => setEmpresa(e.target.value)}>{empresas.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select></div>
        <div><label className="label" htmlFor="mes">Mes</label><input id="mes" type="month" className="input w-44" value={mes} onChange={(e) => setMes(e.target.value)} /></div>
        {puedeOperar && <button className="btn" disabled={ocupado || !empresa} onClick={generar}>Generar Excel del mes</button>}
      </div>
      {msg && <p role="status" className="mt-3 text-sm">{msg}</p>}
      {url && <p className="mt-2"><a className="text-blue-700 underline" href={url}>Descargar Excel</a></p>}
      <h2 className="mt-6 text-sm font-semibold">Exportación al sistema contable</h2>
      {sistema === "bejerman"
        ? <p className="text-sm text-gray-600">Esta empresa usa Bejerman: la planilla de compras (COMPRAS_MEDPAGO.XLS) se genera en <Link href="/admin/bejerman" className="text-blue-700 underline">Exportar a Bejerman</Link>.</p>
        : <p className="text-sm text-gray-600">Esta empresa todavía no tiene un sistema contable definido: la hoja «Facturas» del Excel mensual usa un formato neutro (fecha, comprobante, CUIT, neto, IVA, percepciones, total). Cuando se defina el sistema se agrega su exportador.</p>}
    </div>
  );
}
