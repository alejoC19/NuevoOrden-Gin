import { NextResponse } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";
import { aplicarFormatoCuit, prepararExport, type FacturaBej, type FormatoCuit } from "@/lib/bejerman";
import { escribirXls } from "@/lib/bejerman-xls";
import { facturasParaExportar, mapaCodigos } from "@/lib/bejerman-datos";
import { esBackoffice } from "@/lib/auth";

// POST { empresa_id, incluir_ya, semana }: genera la planilla .xls de esa empresa y marca las facturas como exportadas.
export async function POST(req: Request) {
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!(await esBackoffice(supabase, user))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const b = (await req.json()) as { empresa_id: string; incluir_ya?: boolean; semana?: string; formato_cuit?: FormatoCuit };
  if (!b.empresa_id) return NextResponse.json({ error: "Elegí la empresa." }, { status: 400 });

  const facturas = (await facturasParaExportar(supabase, b.empresa_id, !!b.incluir_ya, b.semana)) as unknown as FacturaBej[];
  const r = prepararExport(facturas, await mapaCodigos(supabase, b.empresa_id));
  if (!r.filas.length) return NextResponse.json({ error: "No hay facturas listas para exportar.", errores: r.errores }, { status: 422 });

  const { error } = await supabase.from("facturas").update({ exportada_bejerman: new Date().toISOString() }).in("id", r.exportadas);
  if (error) return NextResponse.json({ error: "No se pudo marcar como exportadas: " + error.message }, { status: 500 });

  // El importador de Bejerman busca el archivo por su nombre: el mismo que el modelo (COMPRAS_MEDPAGO.XLS).
  const nombre = "COMPRAS_MEDPAGO.XLS";
  const resumen = encodeURIComponent(JSON.stringify({ comprobantes: r.exportadas.length, filas: r.filas.length, errores: r.errores }));
  return new NextResponse(new Uint8Array(escribirXls(aplicarFormatoCuit(r.filas, b.formato_cuit === "texto" || b.formato_cuit === "guiones" ? b.formato_cuit : "numero"))), { headers: {
    "Content-Type": "application/vnd.ms-excel",
    "Content-Disposition": `attachment; filename="${nombre}"`,
    "X-Resumen": resumen, "Access-Control-Expose-Headers": "X-Resumen, Content-Disposition",
  } });
}
