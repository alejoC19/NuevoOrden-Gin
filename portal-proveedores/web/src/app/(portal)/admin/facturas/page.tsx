import { redirect } from "next/navigation";
import Link from "next/link";
import { crearClienteServidor } from "@/lib/supabase/server";
import Acciones from "./Acciones";
import { ESTADOS, ORIGENES } from "@/lib/estados";
import { aplicarFiltros } from "@/lib/filtros-facturas";
import { esBackoffice } from "@/lib/auth";

const fmt = (n: number) => new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(n);
const fmtFecha = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");

// Bandeja de Compras: todas las facturas de todos los proveedores. Solo admin.
export default async function Bandeja({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const f = await searchParams;
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!(await esBackoffice(supabase, user))) redirect("/facturas");
  const [{ data: empresas }, { data: proveedores }] = await Promise.all([
    supabase.from("empresas").select("id, nombre").order("nombre"),
    supabase.from("proveedores").select("id, razon_social").order("razon_social"),
  ]);
  let q = supabase.from("facturas")
    .select("id, origen, fecha_vencimiento, confianza_ocr, tipo_cbte, punto_venta, numero, fecha_emision, neto, iva, percepciones, otros_tributos, total, estado, motivo_observacion, concepto, centro_costo, empresas(nombre), proveedores(cuit, razon_social)")
    .order("fecha_subida", { ascending: false }).limit(300);
  q = aplicarFiltros(q, f);
  const { data: facturas, error } = await q;
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString();

  return (
    <div className="card">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-lg font-semibold">Bandeja de Compras</h1>
        <div className="flex gap-2"><Link href="/subir" className="btn">Subir factura</Link><a href={`/api/admin/facturas/export${qs ? "?" + qs : ""}`} className="btn">Descargar Excel</a></div>
      </div>
      <form className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4" aria-label="Filtros">
        <select name="empresa" defaultValue={f.empresa ?? ""} className="input"><option value="">Todas las empresas</option>{empresas?.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select>
        <select name="estado" defaultValue={f.estado ?? ""} className="input"><option value="">Todos los estados</option>{ESTADOS.map((s) => <option key={s} value={s}>{s}</option>)}</select>
        <select name="origen" defaultValue={f.origen ?? ""} className="input" aria-label="Origen"><option value="">Portal y mail</option>{ORIGENES.map((o) => <option key={o} value={o}>{o}</option>)}</select>
        <select name="proveedor" defaultValue={f.proveedor ?? ""} className="input" aria-label="Proveedor"><option value="">Todos los proveedores</option>{proveedores?.map((p) => <option key={p.id} value={p.id}>{p.razon_social}</option>)}</select>
        <input type="month" name="mes" defaultValue={f.mes} className="input" aria-label="Mes de emisión" />
        <input type="date" name="desde" defaultValue={f.desde} className="input" aria-label="Desde" />
        <input type="date" name="hasta" defaultValue={f.hasta} className="input" aria-label="Hasta" />
        <button className="btn">Filtrar</button>
      </form>
      {error && <p role="alert" className="text-sm text-red-600">No se pudieron cargar las facturas.</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase text-gray-500"><tr><th className="py-2">Proveedor</th><th>Comprobante</th><th>Empresa</th><th>Origen</th><th>Emisión</th><th>Vence</th><th>Neto</th><th>IVA</th><th>Total</th><th>PDF</th><th>Estado y acciones</th></tr></thead>
          <tbody>
            {facturas?.map((x) => {
              const p = x.proveedores as unknown as { cuit: string; razon_social: string } | null;
              return (
                <tr key={x.id} className="border-t align-top">
                  <td className="py-2">{p?.razon_social}<div className="text-xs text-gray-500">{p?.cuit}</div></td>
                  <td>{x.tipo_cbte} {String(x.punto_venta).padStart(4, "0")}-{String(x.numero).padStart(8, "0")}</td>
                  <td>{(x.empresas as unknown as { nombre: string } | null)?.nombre}</td>
                  <td><span className="rounded bg-gray-100 px-1.5 py-0.5 text-xs">{x.origen}</span></td>
                  <td>{fmtFecha(x.fecha_emision)}</td>
                  <td>{fmtFecha(x.fecha_vencimiento)}</td>
                  <td>{fmt(Number(x.neto))}</td>
                  <td>{fmt(Number(x.iva))}</td>
                  <td>{fmt(Number(x.total))}</td>
                  <td><a href={`/api/facturas/${x.id}/pdf`} target="_blank" rel="noreferrer" className="text-blue-700 hover:underline">Ver PDF</a></td>
                  <td>{x.estado === "en_revision" && <Link href={`/admin/revision/${x.id}`} className="mb-1 inline-block text-sm font-medium text-orange-700 underline">Revisar datos{x.confianza_ocr !== null ? ` (confianza ${Number(x.confianza_ocr)}%)` : ""}</Link>}<Acciones id={x.id} estado={x.estado} motivo={x.motivo_observacion} concepto={x.concepto} centroCosto={x.centro_costo} /></td>
                </tr>
              );
            })}
            {facturas?.length === 0 && <tr><td colSpan={11} className="py-6 text-center text-gray-500">No hay facturas con esos filtros.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-gray-500">Mostrando hasta 300 facturas. El Excel baja hasta 5.000 con los mismos filtros. <Link href="/admin/proveedores" className="underline">Proveedores</Link></p>
    </div>
  );
}
