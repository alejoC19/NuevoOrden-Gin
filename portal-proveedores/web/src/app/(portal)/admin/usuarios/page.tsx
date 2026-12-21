import { redirect } from "next/navigation";
import { crearClienteServidor } from "@/lib/supabase/server";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { obtenerContexto, contextoPuede } from "@/lib/auth";
import AdminUsuarios from "./AdminUsuarios";

// Usuarios de back office por empresa y rol. Solo administradores.
export default async function Page() {
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  const ctx = await obtenerContexto(supabase, user);
  if (!contextoPuede(ctx, "administrar")) redirect("/facturas");
  const [{ data: empresas }, { data: filas }] = await Promise.all([
    supabase.from("empresas").select("id, nombre").order("nombre"),
    supabase.from("usuarios_empresa").select("auth_user_id, empresa_id, rol, activo").order("created_at"),
  ]);
  // Los mails viven en auth.users: se leen con la service_role (solo servidor, ya autorizado arriba)
  const emails = new Map<string, string>();
  try {
    const admin = crearClienteAdmin();
    for (const id of new Set((filas ?? []).map((f) => f.auth_user_id))) {
      const { data } = await admin.auth.admin.getUserById(id);
      if (data.user?.email) emails.set(id, data.user.email);
    }
  } catch { /* sin service_role se muestra el id */ }
  const lista = (filas ?? []).map((f) => ({ ...f, email: emails.get(f.auth_user_id) ?? f.auth_user_id }));
  return <AdminUsuarios empresas={empresas ?? []} usuarios={lista} yo={user!.id} />;
}
