import { redirect } from "next/navigation";
import Link from "next/link";
import { crearClienteServidor } from "@/lib/supabase/server";
import { contextoPuede, obtenerContexto } from "@/lib/auth";
import Catalogo, { type Habitual } from "./Catalogo";

// Catálogo de pagos habituales: asignar empresa, monto, día, periodicidad y si requiere factura.
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const f = await searchParams;
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  const ctx = await obtenerContexto(supabase, user);
  if (!contextoPuede(ctx, "ver")) redirect("/facturas");
  const { data: empresas } = await supabase.from("empresas").select("id, nombre").eq("activa", true).order("nombre");
  let q = supabase.from("pagos_habituales").select("id, empresa_id, concepto, detalle, proveedor_nombre, centro_costo, monto_estimado, moneda, dia_vencimiento, periodicidad, mes_base, requiere_factura, activo, revisar, nota_revision, empresa_confirmada, vigente_hasta")
    .order("concepto").order("centro_costo").limit(1000);
  if (f.empresa) q = q.eq("empresa_id", f.empresa);
  if (f.revisar === "1") q = q.or("revisar.eq.true,empresa_confirmada.eq.false");
  const { data } = await q;
  return (
    <div className="space-y-4">
      <div className="card">
        <div className="flex items-center gap-3"><h1 className="text-lg font-semibold">Catálogo de pagos habituales</h1><Link href="/admin/pagos-habituales" className="ml-auto text-sm underline">← Pagos del mes</Link></div>
        <p className="mt-1 text-sm text-gray-500">La carga inicial asignó todo a Taurusmania de forma provisoria: confirmá la empresa de cada pago. ⚠ = revisar periodicidad o monto.</p>
        <form className="mt-3 flex flex-wrap gap-3" aria-label="Filtros">
          <select name="empresa" defaultValue={f.empresa ?? ""} className="input w-56" aria-label="Empresa"><option value="">Todas las empresas</option>{empresas?.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="revisar" value="1" defaultChecked={f.revisar === "1"} /> Solo para revisar</label>
          <button className="btn">Filtrar</button>
        </form>
      </div>
      <Catalogo items={(data ?? []).map((x) => ({ ...x, monto_estimado: Number(x.monto_estimado) })) as Habitual[]} empresas={empresas ?? []} puedeEditar={contextoPuede(ctx, "operar")} />
    </div>
  );
}
