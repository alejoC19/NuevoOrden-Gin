import Link from "next/link";
import { redirect } from "next/navigation";
import { crearClienteServidor } from "@/lib/supabase/server";
import SalirBoton from "./SalirBoton";
import { obtenerContexto, contextoPuede } from "@/lib/auth";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const ctx = await obtenerContexto(supabase, user);
  const backoffice = contextoPuede(ctx, "ver");
  const administra = contextoPuede(ctx, "administrar");
  const { data: prov } = await supabase.from("proveedores").select("razon_social").maybeSingle();
  return (
    <>
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-6 px-4 py-3 text-sm">
          <b>Portal de Proveedores</b>
          <Link href="/subir" className="hover:underline">Subir factura</Link>
          <Link href="/facturas" className="hover:underline">Mis facturas</Link>
          <Link href="/datos" className="hover:underline">Mis datos</Link>
          {backoffice && <><Link href="/admin/facturas" className="hover:underline">Bandeja de Compras</Link><Link href="/admin/ordenes-pago" className="hover:underline">Órdenes de pago</Link><Link href="/admin/dashboard" className="hover:underline">Dashboard</Link><Link href="/admin/pagos-habituales" className="hover:underline">Pagos habituales</Link><Link href="/admin/correos" className="hover:underline">Correos</Link><Link href="/admin/reportes" className="hover:underline">Reportes</Link><Link href="/admin/alertas" className="hover:underline">Alertas</Link><Link href="/admin/cierres" className="hover:underline">Cierre mensual</Link><Link href="/admin/bejerman" className="hover:underline">Exportar a Bejerman</Link><Link href="/admin/proveedores" className="hover:underline">Proveedores</Link></>}
          {administra && <><Link href="/admin/empresas" className="hover:underline">Empresas</Link><Link href="/admin/usuarios" className="hover:underline">Usuarios</Link><Link href="/admin/auditoria" className="hover:underline">Auditoría</Link></>}
          <span className="ml-auto text-gray-500">{prov?.razon_social ?? user.email}</span>
          <SalirBoton />
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
    </>
  );
}
