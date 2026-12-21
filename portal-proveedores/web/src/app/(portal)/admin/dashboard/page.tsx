import { redirect } from "next/navigation";
import Link from "next/link";
import { crearClienteServidor } from "@/lib/supabase/server";
import { contextoPuede, obtenerContexto } from "@/lib/auth";
import { resumenCuentasPorPagar, type Celda } from "@/lib/dashboard";

const fmt = (t: Celda["total"]) => Object.entries(t).map(([m, n]) => new Intl.NumberFormat("es-AR", { style: "currency", currency: m }).format(n)).join(" + ") || "—";

// Dashboard por empresa: cuentas por pagar (vencidas, por vencer 7/15/30), pendientes de OP y facturas por aprobar.
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const f = await searchParams;
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  const ctx = await obtenerContexto(supabase, user);
  if (!contextoPuede(ctx, "ver")) redirect("/facturas");
  const { data: empresas } = await supabase.from("empresas").select("id, nombre").eq("activa", true).order("nombre");
  const empresa = empresas?.find((e) => e.id === f.empresa) ?? empresas?.[0];
  if (!empresa) return <div className="card">No hay empresas para mostrar.</div>;

  const [{ data: facturas }, { data: enOp }] = await Promise.all([
    supabase.from("facturas").select("id, estado, tipo_cbte, total, moneda, fecha_vencimiento").eq("empresa_id", empresa.id)
      .in("estado", ["subida", "validada", "observada", "en_revision", "aprobada", "programada"]).limit(5000),
    supabase.from("op_facturas").select("factura_id, ordenes_pago!inner(empresa_id)").eq("activa", true).eq("ordenes_pago.empresa_id", empresa.id),
  ]);
  const hoy = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });
  const r = resumenCuentasPorPagar((facturas ?? []).map((x) => ({ ...x, total: Number(x.total) })), new Set((enOp ?? []).map((x) => x.factura_id)), hoy);
  const tarjeta = (titulo: string, c: Celda, href: string, tono = "") => (
    <Link href={href} className={`card block hover:shadow-md ${tono}`}><div className="text-xs uppercase text-gray-500">{titulo}</div><div className="mt-1 text-2xl font-semibold">{c.n}</div><div className="text-sm text-gray-600">{fmt(c.total)}</div></Link>
  );
  return (
    <div className="space-y-4">
      <form className="flex items-center gap-3" aria-label="Empresa">
        <h1 className="text-lg font-semibold">Dashboard</h1>
        <select name="empresa" defaultValue={empresa.id} className="input w-60" aria-label="Empresa">{empresas?.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select>
        <button className="btn">Ver</button>
      </form>
      <h2 className="text-sm font-semibold text-gray-600">A pagar (aprobadas y programadas)</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {tarjeta("Vencidas", r.vencidas, `/admin/facturas?empresa=${empresa.id}&estado=aprobada`, "border-red-300")}
        {tarjeta("Vencen en 7 días", r.vence7, `/admin/facturas?empresa=${empresa.id}&estado=aprobada`)}
        {tarjeta("Vencen en 8 a 15 días", r.vence15, `/admin/facturas?empresa=${empresa.id}&estado=aprobada`)}
        {tarjeta("Vencen en 16 a 30 días", r.vence30, `/admin/facturas?empresa=${empresa.id}&estado=aprobada`)}
      </div>
      <h2 className="text-sm font-semibold text-gray-600">Pendientes</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {tarjeta("Aprobadas sin OP", r.pendientesOp, `/admin/ordenes-pago?empresa=${empresa.id}`)}
        {tarjeta("Por aprobar", r.porAprobar, `/admin/facturas?empresa=${empresa.id}&estado=subida`)}
        {tarjeta("En revisión", r.enRevision, `/admin/facturas?empresa=${empresa.id}&estado=en_revision`, "border-orange-300")}
        {tarjeta("Sin fecha de vencimiento", r.sinVencimiento, `/admin/facturas?empresa=${empresa.id}&estado=aprobada`)}
      </div>
    </div>
  );
}
