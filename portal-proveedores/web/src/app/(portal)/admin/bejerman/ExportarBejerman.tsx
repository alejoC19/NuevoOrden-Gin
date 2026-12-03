"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { DetalleImpositivo } from "@/lib/bejerman";

export interface Item {
  id: string; proveedor_id: string; proveedor: string; comprobante: string;
  neto: number; iva: number; percepciones: number; otros: number; total: number;
  concepto: string | null; detalle: DetalleImpositivo | null; codigo: string; error: string | null; yaExportada: boolean;
}
const fmtAr = (n: number) => n.toFixed(2).replace(".", ",");
const fmtMoneda = (n: number) => new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(n);

function Fila({ it, empresaId, alCambiar }: { it: Item; empresaId: string; alCambiar: () => void }) {
  const det = it.detalle;
  const [codigo, setCodigo] = useState(it.codigo);
  const [concepto, setConcepto] = useState(it.concepto ?? "");
  const [ali, setAli] = useState(det?.alicuotas?.map((a) => `${a.tasa}:${fmtAr(a.neto)}:${fmtAr(a.iva)}`).join("; ") ?? "");
  const [ng, setNg] = useState(det?.no_gravado !== undefined ? fmtAr(det.no_gravado) : it.otros ? fmtAr(it.otros) : "");
  const [per, setPer] = useState(det?.percepciones?.map((p) => `${p.tipo}:${fmtAr(p.importe)}`).join("; ") ?? "");
  const [msg, setMsg] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function guardar() {
    setOcupado(true); setMsg(null);
    try {
      if (codigo.trim() && codigo.trim() !== it.codigo) {
        const r = await fetch("/api/admin/bejerman/codigo", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ empresa_id: empresaId, proveedor_id: it.proveedor_id, codigo }) });
        if (!r.ok) throw new Error((await r.json()).error);
      }
      const cambios: Record<string, unknown> = { concepto };
      if (ali.trim()) cambios.desglose = { alicuotas: ali, no_gravado: ng, percepciones: per };
      const r2 = await fetch(`/api/admin/facturas/${it.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cambios) });
      if (!r2.ok) throw new Error((await r2.json()).error);
      alCambiar();
    } catch (e) { setMsg((e as Error).message); } finally { setOcupado(false); }
  }

  return (
    <tr className="border-t align-top">
      <td className="py-2">{it.proveedor}<div className="text-xs text-gray-500">{it.comprobante}{it.yaExportada && " · ya exportada"}</div></td>
      <td className="text-xs">Neto {fmtMoneda(it.neto)}<br />IVA {fmtMoneda(it.iva)}<br />Percep. {fmtMoneda(it.percepciones)}<br />Otros {fmtMoneda(it.otros)}<br /><b>Total {fmtMoneda(it.total)}</b></td>
      <td className="space-y-1">
        <input className="input !py-1 text-xs" placeholder="Código de Bejerman" aria-label="Código de Bejerman" value={codigo} onChange={(e) => setCodigo(e.target.value)} />
        <input className="input !py-1 text-xs" placeholder="Concepto (ej. AG)" aria-label="Concepto" value={concepto} onChange={(e) => setConcepto(e.target.value)} />
      </td>
      <td className="space-y-1">
        <input className="input !py-1 text-xs" placeholder="Alícuotas: 21:1000,00:210,00; 10.5:500,00:52,50" aria-label="Alícuotas" value={ali} onChange={(e) => setAli(e.target.value)} />
        <input className="input !py-1 text-xs" placeholder="No gravado" aria-label="No gravado" value={ng} onChange={(e) => setNg(e.target.value)} />
        <input className="input !py-1 text-xs" placeholder="Percepciones: IVA:6640,12; IIBB_CABA:6640,12" aria-label="Percepciones" value={per} onChange={(e) => setPer(e.target.value)} />
      </td>
      <td className="text-xs">
        {it.error ? <span className="text-red-700">⚠ {it.error}</span> : <span className="text-emerald-700">✔ Lista</span>}
        <div className="mt-1"><button className="btn !py-1 text-xs" disabled={ocupado} onClick={guardar}>Guardar</button></div>
        {msg && <p role="alert" className="mt-1 text-red-600">{msg}</p>}
      </td>
    </tr>
  );
}

export default function ExportarBejerman({ empresas, empresaId, incluirYa, semana, items }: { empresas: { id: string; nombre: string }[]; empresaId: string; incluirYa: boolean; semana: string; items: Item[] }) {
  const router = useRouter();
  const [informe, setInforme] = useState<string[] | null>(null);
  const [generando, setGenerando] = useState(false);
  const listas = items.filter((i) => !i.error).length;

  async function generar() {
    setGenerando(true); setInforme(null);
    const r = await fetch("/api/admin/bejerman", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ empresa_id: empresaId, incluir_ya: incluirYa, semana }) });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      setGenerando(false);
      return setInforme([j.error ?? "No se pudo generar la planilla.", ...(j.errores ?? [])]);
    }
    const res = JSON.parse(decodeURIComponent(r.headers.get("X-Resumen") ?? "{}")) as { comprobantes: number; filas: number; errores: string[] };
    const nombre = /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") ?? "")?.[1] ?? "COMPRAS.xls";
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement("a"); a.href = url; a.download = nombre; a.click(); URL.revokeObjectURL(url);
    setInforme([`${nombre}: ${res.comprobantes} comprobante(s), ${res.filas} fila(s).`, ...(res.errores.length ? [`No se exportaron ${res.errores.length}:`, ...res.errores] : [])]);
    setGenerando(false); router.refresh();
  }

  return (
    <div className="card">
      <h1 className="mb-1 text-lg font-semibold">Exportar a Bejerman</h1>
      <p className="mb-4 text-sm text-gray-600">Cada empresa tiene su propia base en Bejerman, así que la planilla sale de a una empresa. Entran las facturas aprobadas o programadas que todavía no se exportaron.</p>
      <form className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4" aria-label="Filtros">
        <select name="empresa" defaultValue={empresaId} className="input" aria-label="Empresa"><option value="">Elegí la empresa…</option>{empresas.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select>
        <input name="semana" defaultValue={semana} className="input" placeholder="Semana de carga (opcional, ej. 2027-W02)" aria-label="Semana de carga" />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="ya" value="1" defaultChecked={incluirYa} /> Incluir ya exportadas</label>
        <button className="btn">Ver facturas</button>
      </form>
      {empresaId && (
        <>
          <div className="mb-3 flex items-center justify-between text-sm">
            <span>{items.length} factura(s): <b>{listas} listas</b>, {items.length - listas} con algo para completar.</span>
            <button className="btn" onClick={generar} disabled={generando || listas === 0}>{generando ? "Generando…" : `Generar planilla (${listas})`}</button>
          </div>
          {informe && <div className="mb-3 rounded border border-gray-300 bg-gray-50 p-3 text-sm" role="status">{informe.map((l, i) => <div key={i}>{l}</div>)}</div>}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-gray-500"><tr><th className="py-2">Factura</th><th>Importes</th><th>Código y concepto</th><th>Desglose para Bejerman</th><th>Estado</th></tr></thead>
              <tbody>
                {items.map((it) => <Fila key={it.id + it.codigo + (it.concepto ?? "") + JSON.stringify(it.detalle)} it={it} empresaId={empresaId} alCambiar={() => router.refresh()} />)}
                {items.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-gray-500">No hay facturas aprobadas para exportar de esa empresa.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
