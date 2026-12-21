import { NextResponse } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";
import { traducirErrorRpc } from "@/lib/op";

// POST { pago_id, factura_id }: vincula (confirmación humana). DELETE { pago_id }: desvincula.
async function ejecutar(req: Request, nombre: "vincular_factura_pago" | "desvincular_factura_pago") {
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Tu sesión venció. Volvé a ingresar." }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { pago_id?: string; factura_id?: string };
  if (!b.pago_id || (nombre === "vincular_factura_pago" && !b.factura_id)) return NextResponse.json({ error: "Faltan datos." }, { status: 400 });
  const args = nombre === "vincular_factura_pago" ? { p_pago: b.pago_id, p_factura: b.factura_id } : { p_pago: b.pago_id };
  const { error } = await supabase.rpc(nombre, args);
  const e = traducirErrorRpc(error);
  if (e) return NextResponse.json({ error: error?.code === "23505" ? "La factura ya está asociada a otro pago." : e.error }, { status: e.status });
  return NextResponse.json({ ok: true });
}
export const POST = (req: Request) => ejecutar(req, "vincular_factura_pago");
export const DELETE = (req: Request) => ejecutar(req, "desvincular_factura_pago");
