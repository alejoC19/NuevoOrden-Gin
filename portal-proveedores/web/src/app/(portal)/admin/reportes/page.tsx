import { redirect } from "next/navigation";
import { crearClienteServidor } from "@/lib/supabase/server";
import { contextoPuede, obtenerContexto } from "@/lib/auth";
import GenerarReporte from "./GenerarReporte";

export default async function Page() {
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  const ctx = await obtenerContexto(supabase, user);
  if (!contextoPuede(ctx, "ver")) redirect("/facturas");
  const { data: empresas } = await supabase.from("empresas").select("id, nombre, sistema_contable").eq("activa", true).order("nombre");
  const hoy = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });
  return <GenerarReporte empresas={empresas ?? []} mesInicial={hoy.slice(0, 7)} puedeOperar={contextoPuede(ctx, "operar")} />;
}
