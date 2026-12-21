import { NextResponse } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";

type Cuerpo = { accion?: "pagar" | "omitir" | "reabrir" | "monto"; monto?: number; fecha?: string; observaciones?: string };

// PATCH: acciones sobre un pago del mes (pagar / omitir / reabrir / ajustar monto).
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Tu sesión venció. Volvé a ingresar." }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as Cuerpo;
  if (b.fecha && !/^\d{4}-\d{2}-\d{2}$/.test(b.fecha)) return NextResponse.json({ error: "La fecha no es válida." }, { status: 400 });
  if (b.monto !== undefined && !(Number.isFinite(b.monto) && b.monto >= 0)) return NextResponse.json({ error: "El monto no es válido." }, { status: 400 });
  const { data: act } = await supabase.from("pagos_programados").select("estado, monto").eq("id", id).maybeSingle();
  if (!act) return NextResponse.json({ error: "No existe o no tenés permiso." }, { status: 403 });
  let c: Record<string, unknown>;
  switch (b.accion) {
    case "pagar": if (act.estado !== "pendiente") return NextResponse.json({ error: "El pago ya no está pendiente." }, { status: 409 });
      c = { estado: "pagado", fecha_pago: b.fecha ?? new Date().toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" }), monto_pagado: b.monto ?? act.monto }; break;
    case "omitir": if (act.estado !== "pendiente") return NextResponse.json({ error: "El pago ya no está pendiente." }, { status: 409 });
      c = { estado: "omitido", observaciones: b.observaciones ?? null }; break;
    case "reabrir": c = { estado: "pendiente", fecha_pago: null, monto_pagado: null }; break;
    case "monto": if (act.estado !== "pendiente" || b.monto === undefined) return NextResponse.json({ error: "Solo se ajusta el monto de un pago pendiente." }, { status: 400 }); c = { monto: b.monto }; break;
    default: return NextResponse.json({ error: "Acción no válida." }, { status: 400 });
  }
  const { error } = await supabase.from("pagos_programados").update(c).eq("id", id);
  if (error) return NextResponse.json({ error: error.code === "42501" ? "No tenés permiso para hacer esto." : "No se pudo guardar." }, { status: error.code === "42501" ? 403 : 500 });
  return NextResponse.json({ ok: true });
}
