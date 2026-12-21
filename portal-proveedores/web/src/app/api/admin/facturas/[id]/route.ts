import { NextResponse } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";
import { cambioDeEstado } from "@/lib/flujo";
import { type DetalleImpositivo } from "@/lib/bejerman";
import { validarFactura } from "@/lib/validaciones";
import type { TipoCbte } from "@/lib/qr";
import { esBackoffice } from "@/lib/auth";

interface DatosEditables { punto_venta: number; numero: number; fecha_emision: string; neto: number; iva: number; percepciones: number; otros_tributos: number; total: number; cae?: string | null; letra?: string | null }

// PATCH { estado?, motivo?, concepto?, centro_costo?, detalle? }: acciones de Compras sobre una factura.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!(await esBackoffice(supabase, user))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const b = (await req.json()) as { estado?: string; motivo?: string; concepto?: string; centro_costo?: string; detalle?: DetalleImpositivo; datos?: DatosEditables };
  const { data: f } = await supabase.from("facturas").select("estado, tipo_cbte, proveedores(dias_pago)").eq("id", id).maybeSingle();
  if (!f) return NextResponse.json({ error: "No encontramos la factura." }, { status: 404 });

  const cambios: Record<string, unknown> = {};
  if (b.estado) {
    const r = cambioDeEstado(f.estado, b.estado, b.motivo);
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
    Object.assign(cambios, r);
    if (b.estado === "aprobada") cambios.fecha_aprobacion = new Date().toISOString();
  }
  if (b.datos) {
    // Corrección de los datos leídos (revisión): solo mientras la factura no avanzó en el flujo
    if (!["en_revision", "subida", "validada", "observada"].includes(f.estado)) return NextResponse.json({ error: "Esta factura ya no se puede corregir." }, { status: 400 });
    const d = b.datos, n = (v: unknown) => Number(v);
    const letras = ["A", "B", "C", "M"];
    if (d.letra !== undefined && d.letra !== null && d.letra !== "" && !letras.includes(d.letra)) return NextResponse.json({ error: "Letra inválida." }, { status: 400 });
    const hoy = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });
    const { data: conf } = await supabase.from("configuracion").select("valor").eq("clave", "tolerancia_redondeo").maybeSingle();
    const errs = validarFactura({ tipoCbte: f.tipo_cbte as TipoCbte, puntoVenta: n(d.punto_venta), numero: n(d.numero), fechaEmision: String(d.fecha_emision),
      neto: n(d.neto), iva: n(d.iva), percepciones: n(d.percepciones), otrosTributos: n(d.otros_tributos), total: n(d.total) },
      { cuitProveedor: "", cuitEmpresa: null, hoy, tolerancia: Number(conf?.valor ?? 1) });
    if (errs.length) return NextResponse.json({ error: errs.join(" ") }, { status: 400 });
    const dias = (f.proveedores as unknown as { dias_pago: number } | null)?.dias_pago ?? 0;
    const venc = new Date(String(d.fecha_emision) + "T00:00:00Z"); venc.setUTCDate(venc.getUTCDate() + dias);
    Object.assign(cambios, { punto_venta: n(d.punto_venta), numero: n(d.numero), fecha_emision: d.fecha_emision, neto: n(d.neto), iva: n(d.iva),
      percepciones: n(d.percepciones), otros_tributos: n(d.otros_tributos), total: n(d.total), cae: d.cae ? String(d.cae).replace(/\D/g, "") : null,
      letra: d.letra || null, fecha_vencimiento: venc.toISOString().slice(0, 10) });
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
  if (error?.code === "42501") return NextResponse.json({ error: error.message }, { status: 403 });
  if (error) return NextResponse.json({ error: error.code === "23505" ? "Ya existe otra factura con ese número para este proveedor." : "No se pudo guardar: " + error.message }, { status: error.code === "23505" ? 409 : 500 });
  return NextResponse.json({ ok: true });
}
