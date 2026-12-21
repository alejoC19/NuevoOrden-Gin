import type { SupabaseClient, User } from "@supabase/supabase-js";
import { algunoPuede, esRol, type Accion, type Rol } from "./roles";

export type Membresia = { empresa_id: string; rol: Rol };
export type Contexto = { superadmin: boolean; membresias: Membresia[] };

/** superadmin = JWT app_metadata.rol === 'admin' (el de siempre, ve todas las empresas); el resto sale de usuarios_empresa. */
export async function obtenerContexto(supabase: SupabaseClient, user: User | null): Promise<Contexto> {
  if (!user) return { superadmin: false, membresias: [] };
  const superadmin = user.app_metadata?.rol === "admin";
  const { data } = await supabase.from("usuarios_empresa").select("empresa_id, rol").eq("auth_user_id", user.id).eq("activo", true);
  const membresias = (data ?? []).filter((m) => esRol(m.rol)).map((m) => ({ empresa_id: m.empresa_id as string, rol: m.rol as Rol }));
  return { superadmin, membresias };
}

export const contextoPuede = (c: Contexto, accion: Accion) => c.superadmin || algunoPuede(c.membresias.map((m) => m.rol), accion);

/** ¿Es de back office (ve la Bandeja, etc.)? Los proveedores no. */
export async function esBackoffice(supabase: SupabaseClient, user: User | null, accion: Accion = "ver") {
  if (!user) return false;
  if (user.app_metadata?.rol === "admin") return true;
  return contextoPuede(await obtenerContexto(supabase, user), accion);
}
