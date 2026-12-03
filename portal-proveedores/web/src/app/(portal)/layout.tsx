import Link from "next/link";
import { redirect } from "next/navigation";
import { crearClienteServidor } from "@/lib/supabase/server";
import SalirBoton from "./SalirBoton";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: prov } = await supabase.from("proveedores").select("razon_social").maybeSingle();
  return (
    <>
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-6 px-4 py-3 text-sm">
          <b>Portal de Proveedores</b>
          <Link href="/subir" className="hover:underline">Subir factura</Link>
          <Link href="/facturas" className="hover:underline">Mis facturas</Link>
          <Link href="/datos" className="hover:underline">Mis datos</Link>
          {user.app_metadata?.rol === "admin" && <><Link href="/admin/facturas" className="hover:underline">Bandeja de Compras</Link><Link href="/admin/bejerman" className="hover:underline">Exportar a Bejerman</Link><Link href="/admin/proveedores" className="hover:underline">Proveedores</Link></>}
          <span className="ml-auto text-gray-500">{prov?.razon_social ?? user.email}</span>
          <SalirBoton />
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
    </>
  );
}
