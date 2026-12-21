import { NextResponse } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";
import { esBackoffice } from "@/lib/auth";

// PUT { empresa_id, proveedor_id, codigo }: código del proveedor en la base de Bejerman de esa empresa.
export async function PUT(req: Request) {
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!(await esBackoffice(supabase, user))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const b = (await req.json()) as { empresa_id: string; proveedor_id: string; codigo: string };
  const codigo = (b.codigo ?? "").trim();
  if (!b.empresa_id || !b.proveedor_id || !codigo) return NextResponse.json({ error: "Escribí el código de Bejerman." }, { status: 400 });
  const { error } = await supabase.from("proveedor_codigos_bejerman").upsert({ empresa_id: b.empresa_id, proveedor_id: b.proveedor_id, codigo }, { onConflict: "empresa_id,proveedor_id" });
  if (error) return NextResponse.json({ error: "No se pudo guardar: " + error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
