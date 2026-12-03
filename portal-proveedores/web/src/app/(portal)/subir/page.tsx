import { crearClienteServidor } from "@/lib/supabase/server";
import SubirForm from "./SubirForm";

export default async function Subir() {
  const supabase = await crearClienteServidor();
  const { data: empresas } = await supabase.from("empresas").select("id, nombre, cuit").order("nombre");
  return <SubirForm empresas={empresas ?? []} />;
}
