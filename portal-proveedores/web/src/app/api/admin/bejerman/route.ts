import { NextResponse } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";
import { prepararExport, type FacturaBej } from "@/lib/bejerman";
import { escribirXls } from "@/lib/bejerman-xls";
import { facturasParaExportar, mapaCodigos } from "@/lib/bejerman-datos";

// POST { empresa_id, incluir_ya, semana }: genera la planilla .xls de esa empresa y marca las facturas como exportadas.
export async function POST(req: Request) {
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (user?.app_metadata?.rol !== "admin") return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const b = (await req.json()) as { empresa_id: string; incluir_ya?: boolean; semana?: string };
  if (!b.empresa_id) return NextResponse.json({ error: "Elegí la empresa." }, { status: 400 });

  const facturas = (await facturasParaExportar(supabase, b.empresa_id, !!b.incluir_ya, b.semana)) as unknown as FacturaBej[];
  const r = prepararExport(facturas, await mapaCodigos(supabase, b.empresa_id));
  if (!r.filas.length) return NextResponse.json({ error: "No hay facturas listas para exportar.", errores: r.errores }, { status: 422 });

  const { error } = await supabase.from("facturas").update({ exportada_bejerman: new Date().toISOString() }).in("id", r.exportadas);
  if (error) return NextResponse.json({ error: "No se pudo marcar como exportadas: " + error.message }, { status: 500 });

  const nombre = `COMPRAS_${facturas[0].empresas.nombre.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "")}_${new Date().toISOString().slice(0, 10)}.xls`;
  const resumen = encodeURIComponent(JSON.stringify({ comprobantes: r.exportadas.length, filas: r.filas.length, errores: r.errores }));
  return new NextResponse(new Uint8Array(escribirXls(r.filas)), { headers: {
    "Content-Type": "application/vnd.ms-excel",
    "Content-Disposition": `attachment; filename="${nombre}"`,
    "X-Resumen": resumen, "Access-Control-Expose-Headers": "X-Resumen, Content-Disposition",
  } });
}
