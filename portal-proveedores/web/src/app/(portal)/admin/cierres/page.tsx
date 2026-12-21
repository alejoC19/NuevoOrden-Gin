import { redirect } from "next/navigation";
import { crearClienteServidor } from "@/lib/supabase/server";
import { contextoPuede, obtenerContexto } from "@/lib/auth";
import CerrarMes from "./CerrarMes";

export default async function Page() {
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  const ctx = await obtenerContexto(supabase, user);
  if (!contextoPuede(ctx, "ver")) redirect("/facturas");
  const [{ data: empresas }, { data: cierres }] = await Promise.all([
    supabase.from("empresas").select("id, nombre").eq("activa", true).order("nombre"),
    supabase.from("cierres_mensuales").select("empresa_id, periodo, cerrado_at, resumen, empresas(nombre)").order("periodo", { ascending: false }).limit(100),
  ]);
  const hoy = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });
  const d = new Date(hoy + "T00:00:00"); d.setMonth(d.getMonth() - 1);
  const anterior = d.toLocaleDateString("sv-SE").slice(0, 7);
  return (
    <div className="space-y-4">
      <CerrarMes empresas={empresas ?? []} mesInicial={anterior} puedeAdministrar={contextoPuede(ctx, "administrar")} />
      <div className="card">
        <h2 className="mb-2 text-sm font-semibold">Meses cerrados</h2>
        {cierres?.map((c) => { const r = c.resumen as { facturas?: number; total_ars?: number };
          return <div key={c.empresa_id + c.periodo} className="flex gap-4 border-t py-1 text-sm"><span className="w-20">{String(c.periodo).slice(0, 7)}</span><span className="w-56">{(c.empresas as unknown as { nombre: string }).nombre}</span><span>{r.facturas ?? 0} comprobantes · {new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(Number(r.total_ars ?? 0))}</span></div>; })}
        {!cierres?.length && <p className="text-sm text-gray-500">Todavía no se cerró ningún mes.</p>}
      </div>
    </div>
  );
}
