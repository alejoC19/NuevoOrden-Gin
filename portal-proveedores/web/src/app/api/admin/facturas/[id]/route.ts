import { NextResponse } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";
import { cambioDeEstado } from "@/lib/flujo";
import { parsearDesglose } from "@/lib/bejerman";

// PATCH { estado?, motivo?, concepto?, centro_costo?, desglose? }: acciones de Compras sobre una factura.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (user?.app_metadata?.rol !== "admin") return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const b = (await req.json()) as { estado?: string; motivo?: string; concepto?: string; centro_costo?: string; desglose?: { alicuotas: string; no_gravado: string; percepciones: string } };
  const { data: f } = await supabase.from("facturas").select("estado").eq("id", id).maybeSingle();
  if (!f) return NextResponse.json({ error: "No encontramos la factura." }, { status: 404 });

  const cambios: Record<string, unknown> = {};
  if (b.estado) {
    const r = cambioDeEstado(f.estado, b.estado, b.motivo);
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
    Object.assign(cambios, r);
    if (b.estado === "aprobada") cambios.fecha_aprobacion = new Date().toISOString();
  }
  if (b.concepto !== undefined) cambios.concepto = b.concepto.trim() || null;
  if (b.centro_costo !== undefined) cambios.centro_costo = b.centro_costo.trim() || null;
  if (b.desglose) {
    try { cambios.detalle_impositivo = parsearDesglose(b.desglose.alicuotas, b.desglose.no_gravado, b.desglose.percepciones); }
    catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 400 }); }
  }
  if (!Object.keys(cambios).length) return NextResponse.json({ error: "Nada para cambiar." }, { status: 400 });

  const { error } = await supabase.from("facturas").update(cambios).eq("id", id);
  if (error) return NextResponse.json({ error: "No se pudo guardar: " + error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
