import { NextResponse } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";
import { cambioDeEstado } from "@/lib/flujo";
import { type DetalleImpositivo } from "@/lib/bejerman";
import { esBackoffice } from "@/lib/auth";

// PATCH { estado?, motivo?, concepto?, centro_costo?, detalle? }: acciones de Compras sobre una factura.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!(await esBackoffice(supabase, user))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const b = (await req.json()) as { estado?: string; motivo?: string; concepto?: string; centro_costo?: string; detalle?: DetalleImpositivo };
  const { data: f } = await supabase.from("facturas").select("estado").eq("id", id).maybeSingle();
  if (!f) return NextResponse.json({ error: "No encontramos la factura." }, { status: 404 });

  const cambios: Record<string, unknown> = {};
  if (b.estado) {
    const r = cambioDeEstado(f.estado, b.estado, b.motivo);
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
    Object.assign(cambios, r);
    if (b.estado === "aprobada") cambios.fecha_aprobacion = new Date().toISOString();
  }
  if (b.concepto !== undefined) cambios.concepto = b.concepto.trim().toUpperCase() || null;
  if (b.centro_costo !== undefined) cambios.centro_costo = b.centro_costo.trim() || null;
  if (b.detalle) {
    const d = b.detalle;
    const nums = [...(d.alicuotas ?? []).flatMap((a) => [a.tasa, a.neto, a.iva]), d.no_gravado ?? 0, ...(d.percepciones ?? []).map((x) => x.importe)];
    if (!d.alicuotas?.length) return NextResponse.json({ error: "Cargá al menos una alícuota (aunque sea 0%)." }, { status: 400 });
    if (nums.some((n) => typeof n !== "number" || !Number.isFinite(n) || n < 0)) return NextResponse.json({ error: "Hay un importe que no es un número válido." }, { status: 400 });
    if ((d.percepciones ?? []).some((x) => !["IVA", "IIBB_CABA", "GANANCIAS"].includes(x.tipo))) return NextResponse.json({ error: "Percepción desconocida." }, { status: 400 });
    cambios.detalle_impositivo = d;
  }
  if (!Object.keys(cambios).length) return NextResponse.json({ error: "Nada para cambiar." }, { status: 400 });

  const { error } = await supabase.from("facturas").update(cambios).eq("id", id);
  if (error) return NextResponse.json({ error: "No se pudo guardar: " + error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
