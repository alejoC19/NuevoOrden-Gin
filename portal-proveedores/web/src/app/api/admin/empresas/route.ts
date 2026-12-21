import { NextResponse } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";
import { esBackoffice } from "@/lib/auth";
import { cuitValido } from "@/lib/cuit";

// PATCH { id, cuit, codigo_bejerman, activa }: edita una empresa. La RLS exige rol admin en ESA empresa.
export async function PATCH(req: Request) {
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!(await esBackoffice(supabase, user, "administrar"))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const b = (await req.json()) as { id?: string; cuit?: string | null; codigo_bejerman?: string | null; activa?: boolean };
  if (!b.id) return NextResponse.json({ error: "Falta la empresa." }, { status: 400 });
  const cuit = b.cuit ? String(b.cuit).replace(/\D/g, "") : null;
  if (cuit && !cuitValido(cuit)) return NextResponse.json({ error: "El CUIT no es válido (revisá el dígito verificador)." }, { status: 400 });
  const { data, error } = await supabase.from("empresas")
    .update({ cuit, codigo_bejerman: b.codigo_bejerman?.trim() || null, activa: b.activa !== false }).eq("id", b.id).select("id");
  if (error) return NextResponse.json({ error: error.code === "23505" ? "Ese CUIT o código ya lo tiene otra empresa." : "No se pudo guardar: " + error.message }, { status: 500 });
  if (!data?.length) return NextResponse.json({ error: "No tenés permiso para editar esa empresa." }, { status: 403 });
  return NextResponse.json({ ok: true });
}
