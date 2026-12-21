import { crearClienteServidor } from "@/lib/supabase/server";
import { contextoPuede, obtenerContexto } from "@/lib/auth";
import SubirForm from "./SubirForm";

export default async function Subir() {
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  const backoffice = contextoPuede(await obtenerContexto(supabase, user), "operar");
  const { data: empresas } = await supabase.from("empresas").select("id, nombre, cuit").eq("activa", true).order("nombre");
  // El back office carga en nombre de un proveedor; el proveedor solo ve su propia ficha (RLS)
  const { data: proveedores } = backoffice ? await supabase.from("proveedores").select("id, razon_social, cuit").eq("activo", true).order("razon_social") : { data: null };
  return <SubirForm empresas={empresas ?? []} proveedores={proveedores} />;
}
