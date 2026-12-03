import { redirect } from "next/navigation";
import { crearClienteServidor } from "@/lib/supabase/server";
import ImportarProveedores from "./ImportarProveedores";

export default async function Page() {
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (user?.app_metadata?.rol !== "admin") redirect("/facturas");
  const { data } = await supabase.from("proveedores").select("id, cuit, razon_social, email, usuarios_proveedor(auth_user_id)").order("razon_social");
  const lista = (data ?? []).map((p) => ({ cuit: p.cuit, razon_social: p.razon_social, email: p.email, invitado: (p.usuarios_proveedor as unknown[] | null)?.length ? true : false }));
  return <ImportarProveedores existentes={lista} />;
}
