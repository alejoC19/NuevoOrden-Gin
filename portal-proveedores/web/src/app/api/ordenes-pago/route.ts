import { NextResponse } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";
import { traducirErrorRpc } from "@/lib/op";

// POST { empresa_id, proveedor_id, facturas: uuid[], fecha?, observaciones? }: crea una OP (un proveedor + una empresa).
export async function POST(req: Request) {
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Tu sesión venció. Volvé a ingresar." }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { empresa_id?: string; proveedor_id?: string; facturas?: string[]; fecha?: string; observaciones?: string };
  if (!b.empresa_id || !b.proveedor_id || !Array.isArray(b.facturas) || !b.facturas.length) return NextResponse.json({ error: "Elegí la empresa, el proveedor y al menos una factura." }, { status: 400 });
  if (b.fecha && !/^\d{4}-\d{2}-\d{2}$/.test(b.fecha)) return NextResponse.json({ error: "La fecha no es válida." }, { status: 400 });
  const { data, error } = await supabase.rpc("crear_op", { p_empresa: b.empresa_id, p_proveedor: b.proveedor_id, p_facturas: b.facturas, p_fecha: b.fecha || null, p_obs: b.observaciones ?? null });
  const e = traducirErrorRpc(error);
  if (e) return NextResponse.json({ error: e.error }, { status: e.status });
  return NextResponse.json({ ok: true, id: data });
}
