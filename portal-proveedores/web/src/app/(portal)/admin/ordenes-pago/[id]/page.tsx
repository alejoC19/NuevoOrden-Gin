import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { crearClienteServidor } from "@/lib/supabase/server";
import { contextoPuede, obtenerContexto } from "@/lib/auth";
import { COLOR_OP } from "@/lib/op";
import AccionesOp from "./AccionesOp";

const fmt = (n: number, m = "ARS") => new Intl.NumberFormat("es-AR", { style: "currency", currency: m }).format(n);
const fmtFecha = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  const ctx = await obtenerContexto(supabase, user);
  if (!contextoPuede(ctx, "ver")) redirect("/facturas");
  const { data: o } = await supabase.from("ordenes_pago")
    .select("id, estado, total, moneda, semana_pago, fecha_programada, fecha_pago, observaciones, motivo_anulacion, nro_op_bejerman, empresas(nombre), proveedores(razon_social, cuit)").eq("id", id).maybeSingle();
  if (!o) notFound();
  const [{ data: fac }, { data: pagos }] = await Promise.all([
    supabase.from("op_facturas").select("activa, facturas(id, tipo_cbte, punto_venta, numero, total, fecha_vencimiento)").eq("op_id", id),
    supabase.from("pagos").select("id, fecha_pago, monto, medio, referencia, observaciones").eq("orden_pago_id", id).order("fecha_pago"),
  ]);
  const pagado = (pagos ?? []).reduce((a, p) => a + Number(p.monto), 0);
  const prov = o.proveedores as unknown as { razon_social: string; cuit: string };
  return (
    <div className="card">
      <div className="mb-3 flex items-center justify-between">
        <h1 className="text-lg font-semibold">Orden de pago · {prov.razon_social}</h1>
        <Link href="/admin/ordenes-pago" className="text-sm underline">← Volver</Link>
      </div>
      <p className="text-sm text-gray-600">{(o.empresas as unknown as { nombre: string }).nombre} · CUIT {prov.cuit} · semana {o.semana_pago} · programada {fmtFecha(o.fecha_programada)}
        <span className={`ml-2 rounded-full px-2 py-0.5 text-xs text-white ${COLOR_OP[o.estado]}`}>{o.estado}</span></p>
      {o.motivo_anulacion && <p className="mt-2 rounded bg-red-50 p-2 text-sm text-red-700">Anulada: {o.motivo_anulacion}</p>}
      <p className="mt-3 text-sm">Total <b>{fmt(Number(o.total), o.moneda)}</b> · pagado <b>{fmt(pagado, o.moneda)}</b> · saldo <b>{fmt(Number(o.total) - pagado, o.moneda)}</b></p>
      <h2 className="mt-4 text-sm font-semibold">Facturas</h2>
      <ul className="text-sm">
        {fac?.map((x) => { const f = x.facturas as unknown as { id: string; tipo_cbte: string; punto_venta: number; numero: number; total: number; fecha_vencimiento: string | null };
          return <li key={f.id} className={`flex gap-4 border-t py-1 ${x.activa ? "" : "text-gray-400 line-through"}`}><span className="w-44">{f.tipo_cbte} {String(f.punto_venta).padStart(4, "0")}-{String(f.numero).padStart(8, "0")}</span><span>{fmt(Number(f.total), o.moneda)}</span><span>vence {fmtFecha(f.fecha_vencimiento)}</span></li>; })}
      </ul>
      <h2 className="mt-4 text-sm font-semibold">Pagos</h2>
      <ul className="text-sm">
        {pagos?.map((p) => <li key={p.id} className="flex gap-4 border-t py-1"><span className="w-24">{fmtFecha(p.fecha_pago)}</span><span className="w-32">{fmt(Number(p.monto), o.moneda)}</span><span>{p.medio}</span><span className="text-gray-500">{p.referencia}</span></li>)}
        {!pagos?.length && <li className="text-gray-500">Sin pagos registrados.</li>}
      </ul>
      <AccionesOp id={o.id} estado={o.estado} saldo={Number(o.total) - pagado} puedeOperar={contextoPuede(ctx, "operar")} />
    </div>
  );
}
