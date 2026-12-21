import { COLOR_ESTADO as COLOR, ESTADOS, etiquetaEstado } from "@/lib/estados";
import { crearClienteServidor } from "@/lib/supabase/server";
import Link from "next/link";

const fmt = (n: number, m: string) => new Intl.NumberFormat("es-AR", { style: "currency", currency: m === "ARS" ? "ARS" : m }).format(n);
const fmtFecha = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");

export default async function MisFacturas({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const f = await searchParams;
  const supabase = await crearClienteServidor();
  const { data: empresas } = await supabase.from("empresas").select("id, nombre").order("nombre");
  let q = supabase.from("facturas")
    .select("id, tipo_cbte, punto_venta, numero, fecha_emision, total, moneda, estado, motivo_observacion, semana_pago, fecha_pago, empresas(nombre)")
    .order("fecha_subida", { ascending: false }).limit(200);
  if (f.empresa) q = q.eq("empresa_id", f.empresa);
  if (f.estado) q = q.eq("estado", f.estado);
  if (f.desde) q = q.gte("fecha_emision", f.desde);
  if (f.hasta) q = q.lte("fecha_emision", f.hasta);
  const { data: facturas, error } = await q;

  return (
    <div className="card">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-lg font-semibold">Mis facturas</h1>
        <Link href="/subir" className="btn">Subir factura</Link>
      </div>
      {f.ok && <p role="status" className="mb-3 rounded-md bg-green-50 p-3 text-sm text-green-800">{f.ok === "revision" ? "Recibimos tu factura. Compras la va a revisar antes de aprobarla." : "Recibimos tu factura."}</p>}
      <form className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5" aria-label="Filtros">
        <select name="empresa" defaultValue={f.empresa ?? ""} className="input"><option value="">Todas las empresas</option>{empresas?.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select>
        <select name="estado" defaultValue={f.estado ?? ""} className="input"><option value="">Todos los estados</option>{ESTADOS.map((s) => <option key={s} value={s}>{s}</option>)}</select>
        <input type="date" name="desde" defaultValue={f.desde} className="input" aria-label="Desde" />
        <input type="date" name="hasta" defaultValue={f.hasta} className="input" aria-label="Hasta" />
        <button className="btn">Filtrar</button>
      </form>
      {error && <p role="alert" className="text-sm text-red-600">No se pudieron cargar las facturas.</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase text-gray-500"><tr><th className="py-2">Comprobante</th><th>Empresa</th><th>Fecha</th><th>Total</th><th>Estado</th><th>Pago</th><th>PDF</th></tr></thead>
          <tbody>
            {facturas?.map((x) => (
              <tr key={x.id} className="border-t align-top">
                <td className="py-2">{x.tipo_cbte} {String(x.punto_venta).padStart(4, "0")}-{String(x.numero).padStart(8, "0")}</td>
                <td>{(x.empresas as unknown as { nombre: string } | null)?.nombre}</td>
                <td>{fmtFecha(x.fecha_emision)}</td>
                <td>{fmt(Number(x.total), x.moneda)}</td>
                <td>
                  <span className={`rounded-full px-2 py-0.5 text-xs text-white ${COLOR[x.estado]}`} data-testid="estado">{etiquetaEstado(x.estado)}</span>
                  {["observada", "en_revision"].includes(x.estado) && x.motivo_observacion && <div className="mt-1 text-xs text-amber-700">Motivo: {x.motivo_observacion}</div>}
                </td>
                <td>{x.fecha_pago ? fmtFecha(x.fecha_pago) : x.semana_pago ? `Est. ${x.semana_pago}` : "—"}</td>
                <td><a href={`/api/facturas/${x.id}/pdf`} target="_blank" rel="noreferrer" className="text-blue-700 hover:underline">Ver PDF</a></td>
              </tr>
            ))}
            {facturas?.length === 0 && <tr><td colSpan={7} className="py-6 text-center text-gray-500">Todavía no hay facturas.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
