import { NextResponse } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";
import { contextoPuede, obtenerContexto } from "@/lib/auth";
import { periodoAFecha } from "@/lib/pagos-habituales";
import { armarReporteMensual, type PagoMes } from "@/lib/reporte-mensual";
import type { FacturaExport } from "@/lib/exportadores";

// POST { empresa_id, periodo: "YYYY-MM" }: arma el Excel del mes, lo guarda en Storage (reportes/{empresa}/{periodo}.xlsx) y devuelve un link firmado de 10 minutos.
export async function POST(req: Request) {
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Tu sesión venció. Volvé a ingresar." }, { status: 401 });
  const ctx = await obtenerContexto(supabase, user);
  if (!contextoPuede(ctx, "operar")) return NextResponse.json({ error: "No tenés permiso para generar reportes." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { empresa_id?: string; periodo?: string };
  const desde = periodoAFecha(b.periodo);
  if (!b.empresa_id || !desde) return NextResponse.json({ error: "Elegí la empresa y un mes válido." }, { status: 400 });
  const { data: emp } = await supabase.from("empresas").select("id, nombre").eq("id", b.empresa_id).maybeSingle();
  if (!emp) return NextResponse.json({ error: "No tenés acceso a esa empresa." }, { status: 403 });
  const [a, m] = b.periodo!.split("-").map(Number);
  const hasta = m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, "0")}-01`;

  const [{ data: fs }, { data: ps }] = await Promise.all([
    supabase.from("facturas").select("id, tipo_cbte, letra, punto_venta, numero, fecha_emision, fecha_vencimiento, neto, iva, percepciones, otros_tributos, total, moneda, estado, proveedores(razon_social, cuit)")
      .eq("empresa_id", emp.id).gte("fecha_emision", desde).lt("fecha_emision", hasta).order("fecha_emision").limit(5000),
    supabase.from("pagos_programados").select("fecha_vencimiento, monto, moneda, estado, factura_id, pagos_habituales(concepto, detalle, proveedor_nombre, centro_costo)").eq("empresa_id", emp.id).eq("periodo", desde).order("fecha_vencimiento").limit(2000),
  ]);
  const facturas = (fs ?? []).map((f) => ({ ...f, neto: Number(f.neto), iva: Number(f.iva), percepciones: Number(f.percepciones), otros_tributos: Number(f.otros_tributos), total: Number(f.total) })) as unknown as FacturaExport[];
  const pagos: PagoMes[] = (ps ?? []).map((p) => { const h = p.pagos_habituales as unknown as { concepto: string; detalle: string | null; proveedor_nombre: string | null; centro_costo: string | null };
    return { vence: p.fecha_vencimiento, concepto: [h.concepto, h.detalle].filter(Boolean).join(" · "), proveedor: h.proveedor_nombre, sede: h.centro_costo, monto: Number(p.monto), moneda: p.moneda, estado: p.estado, factura: p.factura_id ? "Sí" : "No" }; });

  const buf = await armarReporteMensual(emp.nombre, b.periodo!, facturas, pagos);
  const path = `${emp.id}/${b.periodo}.xlsx`;
  const { error } = await supabase.storage.from("reportes").upload(path, buf, { upsert: true, contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  if (error) return NextResponse.json({ error: "No se pudo guardar el reporte." }, { status: 500 });
  const { data: url } = await supabase.storage.from("reportes").createSignedUrl(path, 600, { download: `Reporte_${emp.nombre.replace(/[^A-Za-z0-9]+/g, "_")}_${b.periodo}.xlsx` });
  if (!url) return NextResponse.json({ error: "No se pudo generar el link." }, { status: 500 });
  return NextResponse.json({ ok: true, url: url.signedUrl, comprobantes: facturas.length, pagos: pagos.length });
}
