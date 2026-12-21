import { NextResponse } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { esBackoffice } from "@/lib/auth";

// POST { accion: "ver", path } → link firmado a un adjunto; { accion: "resuelto" | "descartar" } → cierra el correo.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!(await esBackoffice(supabase, user, "operar"))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { accion?: string; path?: string };
  const { data: c } = await supabase.from("correos_entrantes").select("id, adjuntos").eq("id", id).maybeSingle();   // la RLS decide si lo ve
  if (!c) return NextResponse.json({ error: "No existe o no tenés acceso." }, { status: 403 });
  if (b.accion === "ver") {
    const ok = !!b.path && b.path.startsWith(`mail/${id}/`) && (c.adjuntos as { path: string }[]).some((a) => a.path === b.path);
    if (!ok || !b.path) return NextResponse.json({ error: "Adjunto inválido." }, { status: 400 });
    const { data } = await crearClienteAdmin().storage.from("facturas").createSignedUrl(b.path, 300);
    return data ? NextResponse.json({ url: data.signedUrl }) : NextResponse.json({ error: "No se pudo abrir el adjunto." }, { status: 500 });
  }
  if (b.accion !== "resuelto" && b.accion !== "descartar") return NextResponse.json({ error: "Acción no válida." }, { status: 400 });
  const { error } = await supabase.from("correos_entrantes").update({ estado: b.accion === "resuelto" ? "ingresado" : "descartado", resuelto_por: user!.id }).eq("id", id);
  return error ? NextResponse.json({ error: "No se pudo guardar." }, { status: 500 }) : NextResponse.json({ ok: true });
}
