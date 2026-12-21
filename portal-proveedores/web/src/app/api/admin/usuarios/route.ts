import { NextResponse } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { contextoPuede, obtenerContexto } from "@/lib/auth";
import { ROLES_BACKOFFICE, esRol } from "@/lib/roles";

async function autorizar() {
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  const ok = !!user && contextoPuede(await obtenerContexto(supabase, user), "administrar");
  return { supabase, user, ok };
}

// POST { email, empresa_id, rol }: da de alta (e invita por mail si todavía no existe) a un usuario de back office.
export async function POST(req: Request) {
  const { supabase, ok } = await autorizar();
  if (!ok) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const b = (await req.json()) as { email?: string; empresa_id?: string; rol?: string };
  const email = (b.email ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return NextResponse.json({ error: "El mail no es válido." }, { status: 400 });
  if (!b.empresa_id) return NextResponse.json({ error: "Elegí la empresa." }, { status: 400 });
  if (!esRol(b.rol) || !ROLES_BACKOFFICE.includes(b.rol)) return NextResponse.json({ error: "Rol inválido." }, { status: 400 });

  let admin;
  try { admin = crearClienteAdmin(); } catch { return NextResponse.json({ error: "Falta configurar SUPABASE_SERVICE_ROLE_KEY en el servidor." }, { status: 500 }); }
  // ¿Ya existe el usuario de Auth?
  let id: string | undefined; let invitado = false;
  for (let page = 1; page <= 20 && !id; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) return NextResponse.json({ error: "No se pudo consultar los usuarios." }, { status: 500 });
    id = data.users.find((u) => u.email?.toLowerCase() === email)?.id;
    if (data.users.length < 200) break;
  }
  if (!id) {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email);
    if (error || !data.user) return NextResponse.json({ error: "No se pudo invitar: " + (error?.message ?? "error") }, { status: 500 });
    id = data.user.id; invitado = true;
  }
  // Se escribe con el usuario logueado: la RLS exige ser admin de ESA empresa
  const { data: fila, error } = await supabase.from("usuarios_empresa")
    .upsert({ auth_user_id: id, empresa_id: b.empresa_id, rol: b.rol, activo: true }, { onConflict: "auth_user_id,empresa_id" }).select("auth_user_id");
  if (error || !fila?.length) return NextResponse.json({ error: "No tenés permiso de administrador en esa empresa." }, { status: 403 });
  return NextResponse.json({ ok: true, invitado });
}

// PATCH { auth_user_id, empresa_id, rol?, activo? }
export async function PATCH(req: Request) {
  const { supabase, user, ok } = await autorizar();
  if (!ok) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const b = (await req.json()) as { auth_user_id?: string; empresa_id?: string; rol?: string; activo?: boolean };
  if (!b.auth_user_id || !b.empresa_id) return NextResponse.json({ error: "Faltan datos." }, { status: 400 });
  const cambios: Record<string, unknown> = {};
  if (b.rol !== undefined) { if (!esRol(b.rol) || !ROLES_BACKOFFICE.includes(b.rol)) return NextResponse.json({ error: "Rol inválido." }, { status: 400 }); cambios.rol = b.rol; }
  if (b.activo !== undefined) cambios.activo = !!b.activo;
  if (b.auth_user_id === user!.id && (cambios.activo === false || (cambios.rol && cambios.rol !== "admin")))
    return NextResponse.json({ error: "No podés sacarte tu propio acceso de administrador." }, { status: 400 });
  if (!Object.keys(cambios).length) return NextResponse.json({ error: "Nada para cambiar." }, { status: 400 });
  const { data, error } = await supabase.from("usuarios_empresa").update(cambios).eq("auth_user_id", b.auth_user_id).eq("empresa_id", b.empresa_id).select("auth_user_id");
  if (error || !data?.length) return NextResponse.json({ error: "No se pudo cambiar (¿sos administrador de esa empresa?)." }, { status: 403 });
  return NextResponse.json({ ok: true });
}
