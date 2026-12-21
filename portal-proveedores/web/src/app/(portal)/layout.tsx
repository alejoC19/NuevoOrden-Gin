import Link from "next/link";
import { redirect } from "next/navigation";
import { crearClienteServidor } from "@/lib/supabase/server";
import SalirBoton from "./SalirBoton";
import MenuPrincipal from "./MenuPrincipal";
import { obtenerContexto, contextoPuede } from "@/lib/auth";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  // En paralelo: cada consulta a la base cuesta un viaje de red
  const [ctx, { data: prov }] = await Promise.all([obtenerContexto(supabase, user), supabase.from("proveedores").select("razon_social").maybeSingle()]);
  const backoffice = contextoPuede(ctx, "ver");
  const administra = contextoPuede(ctx, "administrar");
  return (
    <>
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-5xl items-center gap-4 px-4 py-3 text-sm">
          <MenuPrincipal backoffice={backoffice} administra={administra} />
          <Link href={backoffice ? "/admin/dashboard" : "/facturas"} className="font-bold">Portal de Proveedores</Link>
          <span className="ml-auto hidden text-gray-500 sm:inline">{prov?.razon_social ?? user.email}</span>
          <SalirBoton />
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
    </>
  );
}
