import { redirect } from "next/navigation";
import Link from "next/link";
import { crearClienteServidor } from "@/lib/supabase/server";
import { contextoPuede, obtenerContexto } from "@/lib/auth";
import { etiquetaPeriodo, periodoAFecha, resumenMes } from "@/lib/pagos-habituales";
import AccionesMes, { type Fila } from "./AccionesMes";

const fmt = (t: Record<string, number>) => Object.entries(t).map(([m, n]) => new Intl.NumberFormat("es-AR", { style: "currency", currency: m }).format(n)).join(" + ") || "—";

// Pagos del mes: vencimientos recurrentes generados desde el catálogo (cron el día 1 o botón "Generar mes").
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const f = await searchParams;
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  const ctx = await obtenerContexto(supabase, user);
  if (!contextoPuede(ctx, "ver")) redirect("/facturas");
  const hoy = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });
  const periodo = periodoAFecha(f.periodo) ? f.periodo! : hoy.slice(0, 7);
  const { data: empresas } = await supabase.from("empresas").select("id, nombre").eq("activa", true).order("nombre");
  let q = supabase.from("pagos_programados")
    .select("id, estado, monto, monto_pagado, moneda, fecha_vencimiento, fecha_pago, factura_id, empresas(nombre), pagos_habituales(concepto, detalle, proveedor_nombre, centro_costo, requiere_factura, revisar, empresa_confirmada)")
    .eq("periodo", periodo + "-01").order("fecha_vencimiento").limit(1000);
  if (f.empresa) q = q.eq("empresa_id", f.empresa);
  const { data } = await q;
  const filas: Fila[] = (data ?? []).map((x) => {
    const h = x.pagos_habituales as unknown as { concepto: string; detalle: string | null; proveedor_nombre: string | null; centro_costo: string | null; requiere_factura: boolean; revisar: boolean; empresa_confirmada: boolean };
    return { id: x.id, estado: x.estado, monto: Number(x.monto), monto_pagado: x.monto_pagado === null ? null : Number(x.monto_pagado), moneda: x.moneda, vence: x.fecha_vencimiento, fecha_pago: x.fecha_pago,
      factura_id: x.factura_id, empresa: (x.empresas as unknown as { nombre: string }).nombre, concepto: [h.concepto, h.detalle].filter(Boolean).join(" · "), proveedor: h.proveedor_nombre, sede: h.centro_costo,
      requiere_factura: h.requiere_factura, revisar: h.revisar };
  });
  const r = resumenMes(filas.map((x) => ({ estado: x.estado, monto: x.monto, monto_pagado: x.monto_pagado, moneda: x.moneda, fecha_vencimiento: x.vence, factura_id: x.factura_id, requiere_factura: x.requiere_factura })), hoy);
  const { count: sinConfirmar } = await supabase.from("pagos_habituales").select("id", { count: "exact", head: true }).eq("activo", true).eq("empresa_confirmada", false);
  return (
    <div className="space-y-4">
      <div className="card">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-lg font-semibold">Pagos habituales · {etiquetaPeriodo(periodo)}</h1>
          <Link href={`/admin/pagos-habituales/matching?periodo=${periodo}`} className="ml-auto text-sm text-blue-700 underline">Sugerir facturas ({r.sinFactura} sin factura)</Link>
          <Link href="/admin/pagos-habituales/catalogo" className=" text-sm text-blue-700 underline">Catálogo ({sinConfirmar ?? 0} con empresa sin confirmar)</Link>
        </div>
        <form className="mt-3 flex flex-wrap gap-3" aria-label="Filtros">
          <input type="month" name="periodo" defaultValue={periodo} className="input w-44" aria-label="Mes" />
          <select name="empresa" defaultValue={f.empresa ?? ""} className="input w-56" aria-label="Empresa"><option value="">Todas las empresas</option>{empresas?.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select>
          <button className="btn">Ver</button>
        </form>
        <p className="mt-3 text-sm text-gray-600">Pendientes <b>{r.pendientes}</b> ({fmt(r.totalPendiente)}) · vencidos <b>{r.vencidos}</b> · pagados <b>{r.pagados}</b> ({fmt(r.totalPagado)}) · omitidos {r.omitidos} · sin factura asociada <b>{r.sinFactura}</b></p>
      </div>
      <AccionesMes filas={filas} periodo={periodo} empresaId={f.empresa ?? null} hoy={hoy} puedeOperar={contextoPuede(ctx, "operar")} />
    </div>
  );
}
