import { redirect } from "next/navigation";
import Link from "next/link";
import { crearClienteServidor } from "@/lib/supabase/server";
import { contextoPuede, obtenerContexto } from "@/lib/auth";
import AccionesCorreo from "./AccionesCorreo";

// Bandeja de correos entrantes: lo que no se pudo ingresar solo espera acá.
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const f = await searchParams;
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  const ctx = await obtenerContexto(supabase, user);
  if (!contextoPuede(ctx, "ver")) redirect("/facturas");
  const estado = f.estado === "ingresado" || f.estado === "descartado" ? f.estado : "pendiente";
  const { data } = await supabase.from("correos_entrantes").select("id, remitente, asunto, recibido_at, estado, motivo, factura_id, adjuntos, empresas(nombre)").eq("estado", estado).order("recibido_at", { ascending: false }).limit(200);
  return (
    <div className="card">
      <div className="mb-3 flex items-center gap-3"><h1 className="text-lg font-semibold">Correos entrantes</h1>
        {["pendiente", "ingresado", "descartado"].map((e) => <Link key={e} href={`/admin/correos?estado=${e}`} className={e === estado ? "font-semibold underline" : "text-gray-600"}>{e}</Link>)}</div>
      <p className="mb-3 text-sm text-gray-500">Los pendientes se cargan a mano desde «Subir factura» (en nombre del proveedor) y después se marcan como resueltos.</p>
      {data?.map((c) => (
        <div key={c.id} className="border-t py-3 text-sm">
          <div><b>{c.asunto || "(sin asunto)"}</b> · {c.remitente} · {(c.empresas as unknown as { nombre: string } | null)?.nombre ?? "empresa sin determinar"} · {new Date(c.recibido_at).toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" })}</div>
          {c.motivo && <div className="text-orange-700">{c.motivo}</div>}
          <AccionesCorreo id={c.id} estado={c.estado} adjuntos={(c.adjuntos as { nombre: string; path: string }[]) ?? []} />
        </div>
      ))}
      {!data?.length && <p className="text-sm text-gray-500">No hay correos {estado}s.</p>}
    </div>
  );
}
