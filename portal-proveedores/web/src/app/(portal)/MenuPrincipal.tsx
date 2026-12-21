"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type Item = { href: string; texto: string };
type Seccion = { titulo: string; items: Item[] };

/** Menú desplegable (hamburguesa) con las secciones agrupadas. Se cierra al navegar, con Escape o al tocar afuera. */
export default function MenuPrincipal({ backoffice, administra }: { backoffice: boolean; administra: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const ruta = usePathname();
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => setAbierto(false), [ruta]);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => { if (caja.current && !caja.current.contains(e.target as Node)) setAbierto(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") setAbierto(false); };
    document.addEventListener("mousedown", fuera); document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("mousedown", fuera); document.removeEventListener("keydown", tecla); };
  }, [abierto]);

  const secciones: Seccion[] = [
    { titulo: "Mis facturas", items: [{ href: "/subir", texto: "Subir factura" }, { href: "/facturas", texto: "Mis facturas" }, { href: "/datos", texto: "Mis datos" }] },
  ];
  if (backoffice) {
    secciones.push(
      { titulo: "Compras", items: [{ href: "/admin/facturas", texto: "Bandeja de Compras" }, { href: "/admin/correos", texto: "Correos" }, { href: "/admin/bejerman", texto: "Exportar a Bejerman" }] },
      { titulo: "Pagos", items: [{ href: "/admin/ordenes-pago", texto: "Órdenes de pago" }, { href: "/admin/pagos-habituales", texto: "Pagos habituales" }, { href: "/admin/alertas", texto: "Alertas" }] },
      { titulo: "Control", items: [{ href: "/admin/dashboard", texto: "Dashboard" }, { href: "/admin/reportes", texto: "Reportes" }, { href: "/admin/cierres", texto: "Cierre mensual" }] },
      { titulo: "Administración", items: [{ href: "/admin/proveedores", texto: "Proveedores" }, ...(administra ? [{ href: "/admin/empresas", texto: "Empresas" }, { href: "/admin/usuarios", texto: "Usuarios" }, { href: "/admin/auditoria", texto: "Auditoría" }] : [])] },
    );
  }
  return (
    <div ref={caja} className="relative">
      <button type="button" aria-label="Menú" aria-expanded={abierto} aria-controls="menu-principal" onClick={() => setAbierto((a) => !a)}
        className="flex items-center gap-2 rounded-md border border-gray-300 px-3 py-2 text-sm font-medium hover:bg-gray-50">
        <span aria-hidden className="flex flex-col gap-1"><i className="block h-0.5 w-5 bg-gray-700" /><i className="block h-0.5 w-5 bg-gray-700" /><i className="block h-0.5 w-5 bg-gray-700" /></span>
        Menú
      </button>
      {abierto && (
        <nav id="menu-principal" aria-label="Principal" className="absolute left-0 top-full z-50 mt-2 max-h-[80vh] w-72 overflow-y-auto rounded-xl border border-gray-200 bg-white p-3 shadow-lg">
          {secciones.map((s) => (
            <div key={s.titulo} className="mb-2 last:mb-0">
              <div className="px-2 py-1 text-xs font-semibold uppercase tracking-wide text-gray-400">{s.titulo}</div>
              {s.items.map((i) => (
                <Link key={i.href} href={i.href} className={`block rounded-md px-3 py-2 text-sm hover:bg-gray-100 ${ruta === i.href || ruta.startsWith(i.href + "/") ? "bg-blue-50 font-medium text-blue-800" : "text-gray-800"}`}>{i.texto}</Link>
              ))}
            </div>
          ))}
        </nav>
      )}
    </div>
  );
}
