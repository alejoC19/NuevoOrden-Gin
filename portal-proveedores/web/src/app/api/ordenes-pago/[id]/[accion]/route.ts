import { NextResponse } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";
import { ACCIONES_OP, MEDIOS_PAGO, traducirErrorRpc, type AccionOp } from "@/lib/op";

// POST /api/ordenes-pago/{id}/{aprobar|programar|pago|anular}
//   programar: { fecha }   pago: { fecha, monto, medio, referencia?, observaciones? }   anular: { motivo }
export async function POST(req: Request, { params }: { params: Promise<{ id: string; accion: string }> }) {
  const { id, accion } = await params;
  if (!(ACCIONES_OP as readonly string[]).includes(accion)) return NextResponse.json({ error: "Acción desconocida." }, { status: 404 });
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Tu sesión venció. Volvé a ingresar." }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { fecha?: string; monto?: number | string; medio?: string; referencia?: string; observaciones?: string; motivo?: string };
  const fechaOk = (f?: string) => !!f && /^\d{4}-\d{2}-\d{2}$/.test(f);

  let res;
  switch (accion as AccionOp) {
    case "aprobar": res = await supabase.rpc("aprobar_op", { p_op: id }); break;
    case "programar":
      if (!fechaOk(b.fecha)) return NextResponse.json({ error: "Elegí la fecha de pago." }, { status: 400 });
      res = await supabase.rpc("programar_op", { p_op: id, p_fecha: b.fecha }); break;
    case "pago": {
      const monto = Number(String(b.monto ?? "").replace(",", "."));
      if (!fechaOk(b.fecha) || !(monto > 0)) return NextResponse.json({ error: "Completá la fecha y un monto mayor a cero." }, { status: 400 });
      if (!MEDIOS_PAGO.some(([v]) => v === b.medio)) return NextResponse.json({ error: "Elegí el medio de pago." }, { status: 400 });
      res = await supabase.rpc("registrar_pago", { p_op: id, p_fecha: b.fecha, p_monto: monto, p_medio: b.medio, p_ref: b.referencia ?? null, p_obs: b.observaciones ?? null }); break;
    }
    case "anular": res = await supabase.rpc("anular_op", { p_op: id, p_motivo: b.motivo ?? "" }); break;
  }
  const e = traducirErrorRpc(res.error);
  if (e) return NextResponse.json({ error: e.error }, { status: e.status });
  return NextResponse.json({ ok: true, resultado: res.data ?? null });
}
