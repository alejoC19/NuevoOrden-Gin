import { NextResponse } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";
import { PERIODICIDADES } from "@/lib/pagos-habituales";

type Cuerpo = { empresa_id?: string; monto_estimado?: number; dia_vencimiento?: number; periodicidad?: string; mes_base?: number | null; requiere_factura?: boolean; activo?: boolean; revisar?: boolean; moneda?: string; proveedor_id?: string | null; vigente_hasta?: string | null };

// PATCH: edita un pago habitual (empresa, monto, día, periodicidad, requiere factura, activo). RLS limita a admin/operador de la empresa.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Tu sesión venció. Volvé a ingresar." }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as Cuerpo;
  const c: Record<string, unknown> = {};
  if (b.empresa_id) { c.empresa_id = b.empresa_id; c.empresa_confirmada = true; }
  if (b.monto_estimado !== undefined) { if (!(b.monto_estimado >= 0)) return NextResponse.json({ error: "El monto no es válido." }, { status: 400 }); c.monto_estimado = b.monto_estimado; }
  if (b.dia_vencimiento !== undefined) { if (!Number.isInteger(b.dia_vencimiento) || b.dia_vencimiento < 1 || b.dia_vencimiento > 31) return NextResponse.json({ error: "El día debe estar entre 1 y 31." }, { status: 400 }); c.dia_vencimiento = b.dia_vencimiento; }
  if (b.periodicidad !== undefined) {
    if (!(PERIODICIDADES as readonly string[]).includes(b.periodicidad)) return NextResponse.json({ error: "Periodicidad no válida." }, { status: 400 });
    c.periodicidad = b.periodicidad;
    if (b.periodicidad !== "mensual" && !b.mes_base) return NextResponse.json({ error: "Indicá el mes de referencia (1 a 12)." }, { status: 400 });
    c.mes_base = b.periodicidad === "mensual" ? null : b.mes_base;
  }
  for (const k of ["requiere_factura", "activo", "revisar"] as const) if (typeof b[k] === "boolean") c[k] = b[k];
  if (b.moneda === "ARS" || b.moneda === "USD") c.moneda = b.moneda;
  if (b.proveedor_id !== undefined) c.proveedor_id = b.proveedor_id;
  if (b.vigente_hasta !== undefined) {
    if (b.vigente_hasta !== null && !/^\d{4}-(0[1-9]|1[0-2])$/.test(b.vigente_hasta)) return NextResponse.json({ error: "El mes de fin no es válido." }, { status: 400 });
    c.vigente_hasta = b.vigente_hasta === null ? null : `${b.vigente_hasta}-01`;
  }
  if (!Object.keys(c).length) return NextResponse.json({ error: "No hay cambios." }, { status: 400 });
  const { data, error } = await supabase.from("pagos_habituales").update(c).eq("id", id).select("id").maybeSingle();
  if (error) return NextResponse.json({ error: "No se pudo guardar." }, { status: 500 });
  if (!data) return NextResponse.json({ error: "No existe o no tenés permiso." }, { status: 403 });
  return NextResponse.json({ ok: true });
}
