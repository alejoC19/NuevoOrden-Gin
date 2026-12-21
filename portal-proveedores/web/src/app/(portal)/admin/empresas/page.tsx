import { redirect } from "next/navigation";
import { crearClienteServidor } from "@/lib/supabase/server";
import { obtenerContexto, contextoPuede } from "@/lib/auth";
import EditorEmpresas from "./EditorEmpresas";

// Administración de empresas: CUIT, código de Bejerman y alta/baja. Ver: back office. Editar: admin.
export default async function Page() {
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  const ctx = await obtenerContexto(supabase, user);
  if (!contextoPuede(ctx, "ver")) redirect("/facturas");
  const { data } = await supabase.from("empresas").select("id, nombre, cuit, codigo_bejerman, activa, monto_aprobacion_admin, email_ingreso, sistema_contable").order("nombre");
  return <EditorEmpresas empresas={data ?? []} puedeEditar={contextoPuede(ctx, "administrar")} />;
}
