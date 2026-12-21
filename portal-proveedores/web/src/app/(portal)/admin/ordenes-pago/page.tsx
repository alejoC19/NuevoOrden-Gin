import { redirect } from "next/navigation";
import Link from "next/link";
import { crearClienteServidor } from "@/lib/supabase/server";
import { contextoPuede, obtenerContexto } from "@/lib/auth";
import { COLOR_OP, ESTADOS_OP } from "@/lib/op";
import NuevaOp, { type Grupo } from "./NuevaOp";

const fmt = (n: number, m = "ARS") => new Intl.NumberFormat("es-AR", { style: "currency", currency: m }).format(n);
const fmtFecha = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");

// Órdenes de pago: facturas aprobadas sin OP (para armar OP) y listado de OP con filtros. Una OP = un proveedor + una empresa.
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const f = await searchParams;
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  const ctx = await obtenerContexto(supabase, user);
  if (!contextoPuede(ctx, "ver")) redirect("/facturas");
  const puedeOperar = contextoPuede(ctx, "operar");

  const [{ data: empresas }, { data: enOp }, { data: aprobadas }] = await Promise.all([
    supabase.from("empresas").select("id, nombre").order("nombre"),
    supabase.from("op_facturas").select("factura_id").eq("activa", true),
    supabase.from("facturas").select("id, empresa_id, proveedor_id, tipo_cbte, punto_venta, numero, total, moneda, fecha_vencimiento, empresas(nombre), proveedores(razon_social, cuit)")
      .eq("estado", "aprobada").order("fecha_vencimiento", { ascending: true, nullsFirst: false }).limit(1000),
  ]);
  const ocupadas = new Set((enOp ?? []).map((x) => x.factura_id));
  const grupos = new Map<string, Grupo>();
  for (const x of aprobadas ?? []) {
    if (ocupadas.has(x.id) || (f.empresa && x.empresa_id !== f.empresa)) continue;
    const k = x.empresa_id + "|" + x.proveedor_id;
    const p = x.proveedores as unknown as { razon_social: string; cuit: string };
    if (!grupos.has(k)) grupos.set(k, { empresa_id: x.empresa_id, proveedor_id: x.proveedor_id, empresa: (x.empresas as unknown as { nombre: string }).nombre, proveedor: p.razon_social, cuit: p.cuit, facturas: [] });
    grupos.get(k)!.facturas.push({ id: x.id, etiqueta: `${x.tipo_cbte} ${String(x.punto_venta).padStart(4, "0")}-${String(x.numero).padStart(8, "0")}`,
      total: Number(x.total), moneda: x.moneda, vence: x.fecha_vencimiento, nc: x.tipo_cbte === "NC" });
  }

  let q = supabase.from("ordenes_pago").select("id, estado, total, moneda, semana_pago, fecha_programada, fecha_pago, empresas(nombre), proveedores(razon_social)").order("created_at", { ascending: false }).limit(200);
  if (f.empresa) q = q.eq("empresa_id", f.empresa);
  if (f.estado) q = q.eq("estado", f.estado);
  const { data: ops } = await q;

  return (
    <div className="space-y-6">
      <div className="card">
        <h1 className="mb-1 text-lg font-semibold">Órdenes de pago</h1>
        <form className="mb-4 flex flex-wrap gap-3" aria-label="Filtros">
          <select name="empresa" defaultValue={f.empresa ?? ""} className="input w-56" aria-label="Empresa"><option value="">Todas las empresas</option>{empresas?.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select>
          <select name="estado" defaultValue={f.estado ?? ""} className="input w-44" aria-label="Estado"><option value="">Todos los estados</option>{ESTADOS_OP.map((s) => <option key={s}>{s}</option>)}</select>
          <button className="btn">Filtrar</button>
        </form>
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase text-gray-500"><tr><th className="py-2">Proveedor</th><th>Empresa</th><th>Total</th><th>Semana</th><th>Programada</th><th>Pagada</th><th>Estado</th><th /></tr></thead>
          <tbody>
            {ops?.map((o) => (
              <tr key={o.id} className="border-t">
                <td className="py-2">{(o.proveedores as unknown as { razon_social: string }).razon_social}</td>
                <td>{(o.empresas as unknown as { nombre: string }).nombre}</td>
                <td>{fmt(Number(o.total), o.moneda)}</td><td>{o.semana_pago}</td><td>{fmtFecha(o.fecha_programada)}</td><td>{fmtFecha(o.fecha_pago)}</td>
                <td><span className={`rounded-full px-2 py-0.5 text-xs text-white ${COLOR_OP[o.estado]}`}>{o.estado}</span></td>
                <td><Link href={`/admin/ordenes-pago/${o.id}`} className="text-blue-700 hover:underline">Abrir</Link></td>
              </tr>
            ))}
            {!ops?.length && <tr><td colSpan={8} className="py-6 text-center text-gray-500">Todavía no hay órdenes de pago.</td></tr>}
          </tbody>
        </table>
      </div>
      <NuevaOp grupos={[...grupos.values()]} puedeOperar={puedeOperar} />
    </div>
  );
}
