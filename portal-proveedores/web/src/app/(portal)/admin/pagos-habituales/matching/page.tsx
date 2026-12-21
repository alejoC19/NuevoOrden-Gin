import { redirect } from "next/navigation";
import Link from "next/link";
import { crearClienteServidor } from "@/lib/supabase/server";
import { contextoPuede, obtenerContexto } from "@/lib/auth";
import { periodoAFecha } from "@/lib/pagos-habituales";
import { sugerir, type FacturaMatch } from "@/lib/matching";
import Sugerencias, { type Item } from "./Sugerencias";

// Sugerencias de matching: pagos del mes que requieren factura y todavía no la tienen. Cada vínculo lo confirma una persona.
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const f = await searchParams;
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  const ctx = await obtenerContexto(supabase, user);
  if (!contextoPuede(ctx, "ver")) redirect("/facturas");
  const hoy = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });
  const periodo = periodoAFecha(f.periodo) ? f.periodo! : hoy.slice(0, 7);

  let q = supabase.from("pagos_programados")
    .select("id, empresa_id, monto, moneda, fecha_vencimiento, empresas(nombre), pagos_habituales!inner(concepto, detalle, proveedor_id, proveedor_nombre, centro_costo, requiere_factura)")
    .eq("periodo", periodo + "-01").eq("estado", "pendiente").is("factura_id", null).eq("pagos_habituales.requiere_factura", true).order("fecha_vencimiento").limit(500);
  if (f.empresa) q = q.eq("empresa_id", f.empresa);
  const { data: pagos } = await q;

  const [{ data: facs }, { data: vinc }, { data: empresas }] = await Promise.all([
    supabase.from("facturas").select("id, empresa_id, proveedor_id, tipo_cbte, total, moneda, fecha_emision, fecha_vencimiento, estado, proveedores(razon_social)")
      .not("estado", "in", "(rechazada,duplicada,huerfana,pagada)").order("fecha_emision", { ascending: false }).limit(3000),
    supabase.from("pagos_programados").select("factura_id").not("factura_id", "is", null),
    supabase.from("empresas").select("id, nombre").eq("activa", true).order("nombre"),
  ]);
  const usadas = new Set((vinc ?? []).map((x) => x.factura_id));
  const candidatas: FacturaMatch[] = (facs ?? []).filter((x) => !usadas.has(x.id)).map((x) => ({ id: x.id, empresa_id: x.empresa_id, proveedor_id: x.proveedor_id, proveedor: (x.proveedores as unknown as { razon_social: string }).razon_social,
    tipo_cbte: x.tipo_cbte, total: Number(x.total), moneda: x.moneda, fecha_emision: x.fecha_emision, fecha_vencimiento: x.fecha_vencimiento, estado: x.estado }));

  const items: Item[] = (pagos ?? []).map((p) => {
    const h = p.pagos_habituales as unknown as { concepto: string; detalle: string | null; proveedor_id: string | null; proveedor_nombre: string | null; centro_costo: string | null };
    const sug = sugerir({ empresa_id: p.empresa_id, moneda: p.moneda, monto: Number(p.monto), fecha_vencimiento: p.fecha_vencimiento, proveedor_id: h.proveedor_id, proveedor_nombre: h.proveedor_nombre }, candidatas);
    return { id: p.id, empresa: (p.empresas as unknown as { nombre: string }).nombre, concepto: [h.concepto, h.detalle].filter(Boolean).join(" · "), proveedor: h.proveedor_nombre, sede: h.centro_costo, monto: Number(p.monto), moneda: p.moneda, vence: p.fecha_vencimiento,
      sugerencias: sug.map((s) => ({ id: s.id, proveedor: s.proveedor, etiqueta: s.tipo_cbte, total: s.total, vence: s.fecha_vencimiento, estado: s.estado, score: s.score, motivos: s.motivos })) };
  });
  return (
    <div className="space-y-4">
      <div className="card">
        <div className="flex items-center gap-3"><h1 className="text-lg font-semibold">Facturas para pagos habituales · {periodo}</h1><Link href={`/admin/pagos-habituales?periodo=${periodo}`} className="ml-auto text-sm underline">← Pagos del mes</Link></div>
        <p className="mt-1 text-sm text-gray-500">Se sugieren facturas por proveedor, monto y fecha. Nada se vincula solo: confirmá cada una.</p>
        <form className="mt-3 flex flex-wrap gap-3" aria-label="Filtros">
          <input type="month" name="periodo" defaultValue={periodo} className="input w-44" aria-label="Mes" />
          <select name="empresa" defaultValue={f.empresa ?? ""} className="input w-56" aria-label="Empresa"><option value="">Todas las empresas</option>{empresas?.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select>
          <button className="btn">Ver</button>
        </form>
      </div>
      <Sugerencias items={items} puedeOperar={contextoPuede(ctx, "operar")} />
    </div>
  );
}
