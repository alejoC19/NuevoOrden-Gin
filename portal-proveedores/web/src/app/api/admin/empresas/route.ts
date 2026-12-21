import { NextResponse } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";
import { esBackoffice } from "@/lib/auth";
import { cuitValido } from "@/lib/cuit";

// PATCH { id, cuit, codigo_bejerman, activa }: edita una empresa. La RLS exige rol admin en ESA empresa.
export async function PATCH(req: Request) {
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!(await esBackoffice(supabase, user, "administrar"))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const b = (await req.json()) as { id?: string; cuit?: string | null; codigo_bejerman?: string | null; activa?: boolean; monto_aprobacion_admin?: number | null; email_ingreso?: string | null; sistema_contable?: string };
  if (!b.id) return NextResponse.json({ error: "Falta la empresa." }, { status: 400 });
  const cuit = b.cuit ? String(b.cuit).replace(/\D/g, "") : null;
  if (cuit && !cuitValido(cuit)) return NextResponse.json({ error: "El CUIT no es válido (revisá el dígito verificador)." }, { status: 400 });
  const tope = b.monto_aprobacion_admin ?? null;
  if (tope !== null && !(Number.isFinite(tope) && tope >= 0)) return NextResponse.json({ error: "El tope de aprobación no es válido." }, { status: 400 });
  const mail = b.email_ingreso?.trim().toLowerCase() || null;
  if (mail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return NextResponse.json({ error: "El mail de ingreso no es válido." }, { status: 400 });
  if (b.sistema_contable && !["bejerman", "generico"].includes(b.sistema_contable)) return NextResponse.json({ error: "Sistema contable no válido." }, { status: 400 });
  const { data, error } = await supabase.from("empresas")
    .update({ cuit, codigo_bejerman: b.codigo_bejerman?.trim() || null, activa: b.activa !== false, monto_aprobacion_admin: tope, email_ingreso: mail, sistema_contable: b.sistema_contable ?? "bejerman" }).eq("id", b.id).select("id");
  if (error) return NextResponse.json({ error: error.code === "23505" ? "Ese CUIT o código ya lo tiene otra empresa." : "No se pudo guardar: " + error.message }, { status: 500 });
  if (!data?.length) return NextResponse.json({ error: "No tenés permiso para editar esa empresa." }, { status: 403 });
  return NextResponse.json({ ok: true });
}
