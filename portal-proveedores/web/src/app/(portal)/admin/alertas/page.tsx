import { redirect } from "next/navigation";
import { crearClienteServidor } from "@/lib/supabase/server";
import { contextoPuede, obtenerContexto } from "@/lib/auth";

const fmt = (n: number, m: string) => new Intl.NumberFormat("es-AR", { style: "currency", currency: m }).format(n);
const fecha = (d: string) => d.split("-").reverse().join("/");
const TITULO: Record<string, string> = { vencida: "Vencidas", vence_7: "Vencen en 7 días", vence_15: "Vencen en 8 a 15 días", vence_30: "Vencen en 16 a 30 días" };

// Alertas de vencimiento: las regenera el cron diario (facturas aprobadas/programadas y pagos habituales pendientes).
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const f = await searchParams;
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  const ctx = await obtenerContexto(supabase, user);
  if (!contextoPuede(ctx, "ver")) redirect("/facturas");
  const { data: empresas } = await supabase.from("empresas").select("id, nombre").eq("activa", true).order("nombre");
  let q = supabase.from("alertas").select("id, tipo, origen, vence, monto, moneda, descripcion, actualizada_at, empresas(nombre)").order("vence").limit(1000);
  if (f.empresa) q = q.eq("empresa_id", f.empresa);
  const { data } = await q;
  const grupos = Object.keys(TITULO).map((t) => ({ t, items: (data ?? []).filter((a) => a.tipo === t) }));
  const ultima = (data ?? []).reduce((m, a) => (a.actualizada_at > m ? a.actualizada_at : m), "");
  return (
    <div className="space-y-4">
      <div className="card">
        <h1 className="text-lg font-semibold">Alertas de vencimiento</h1>
        <p className="mt-1 text-sm text-gray-500">{ultima ? `Actualizadas ${new Date(ultima).toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" })}.` : "Todavía no hay alertas generadas."}</p>
        <form className="mt-3 flex gap-3" aria-label="Filtros"><select name="empresa" defaultValue={f.empresa ?? ""} className="input w-56" aria-label="Empresa"><option value="">Todas las empresas</option>{empresas?.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select><button className="btn">Filtrar</button></form>
      </div>
      {grupos.map(({ t, items }) => (
        <div key={t} className="card">
          <h2 className={`mb-2 text-sm font-semibold ${t === "vencida" ? "text-red-700" : ""}`}>{TITULO[t]} ({items.length})</h2>
          {items.map((a) => <div key={a.id} className="flex flex-wrap gap-4 border-t py-1 text-sm"><span className="w-24">{fecha(a.vence)}</span><span className="w-36">{fmt(Number(a.monto), a.moneda)}</span><span>{a.descripcion}</span><span className="ml-auto text-gray-500">{(a.empresas as unknown as { nombre: string }).nombre}</span></div>)}
          {!items.length && <p className="text-sm text-gray-500">Sin alertas.</p>}
        </div>
      ))}
    </div>
  );
}
