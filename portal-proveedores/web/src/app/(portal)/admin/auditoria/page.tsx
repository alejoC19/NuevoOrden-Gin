import { redirect } from "next/navigation";
import { crearClienteServidor } from "@/lib/supabase/server";
import { contextoPuede, obtenerContexto } from "@/lib/auth";

// Registro de auditoría: cambios de estado (facturas, OP, pagos), vínculos, cierres y cambios de configuración sensible.
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const f = await searchParams;
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  const ctx = await obtenerContexto(supabase, user);
  if (!contextoPuede(ctx, "administrar") && !ctx.membresias.some((m) => m.rol === "direccion")) redirect("/admin/facturas");
  const { data: empresas } = await supabase.from("empresas").select("id, nombre").order("nombre");
  let q = supabase.from("logs_auditoria").select("id, tabla, registro_id, accion, estado_anterior, estado_nuevo, usuario, fecha, detalle, empresas(nombre)").order("fecha", { ascending: false }).limit(300);
  if (f.empresa) q = q.eq("empresa_id", f.empresa);
  if (f.tabla) q = q.eq("tabla", f.tabla);
  if (f.registro) q = q.eq("registro_id", f.registro);
  const { data } = await q;
  return (
    <div className="card">
      <h1 className="mb-3 text-lg font-semibold">Auditoría</h1>
      <form className="mb-4 flex flex-wrap gap-3" aria-label="Filtros">
        <select name="empresa" defaultValue={f.empresa ?? ""} className="input w-56" aria-label="Empresa"><option value="">Todas las empresas</option>{empresas?.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select>
        <select name="tabla" defaultValue={f.tabla ?? ""} className="input w-52" aria-label="Tabla"><option value="">Todo</option>{["facturas", "ordenes_pago", "pagos", "pagos_programados", "cierres_mensuales", "empresas", "usuarios_empresa", "pagos_habituales"].map((t) => <option key={t}>{t}</option>)}</select>
        <input name="registro" defaultValue={f.registro ?? ""} placeholder="ID del registro" className="input w-72" aria-label="ID del registro" />
        <button className="btn">Filtrar</button>
      </form>
      <table className="w-full text-left text-sm">
        <thead className="text-xs uppercase text-gray-500"><tr><th className="py-2">Fecha</th><th>Empresa</th><th>Qué</th><th>Acción</th><th>Cambio</th><th>Usuario</th></tr></thead>
        <tbody>
          {data?.map((l) => (
            <tr key={l.id} className="border-t align-top">
              <td className="whitespace-nowrap py-2">{new Date(l.fecha).toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" })}</td>
              <td>{(l.empresas as unknown as { nombre: string } | null)?.nombre ?? "—"}</td>
              <td>{l.tabla}<div className="font-mono text-xs text-gray-400">{String(l.registro_id).slice(0, 8)}</div></td>
              <td>{l.accion}</td>
              <td>{l.estado_nuevo ? `${l.estado_anterior ?? "—"} → ${l.estado_nuevo}` : l.detalle ? <code className="text-xs">{JSON.stringify(l.detalle).slice(0, 160)}</code> : ""}</td>
              <td className="font-mono text-xs">{l.usuario ? String(l.usuario).slice(0, 8) : "sistema"}</td>
            </tr>
          ))}
          {!data?.length && <tr><td colSpan={6} className="py-6 text-center text-gray-500">Sin registros.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
