import { NextResponse } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";
import { periodoAFecha } from "@/lib/pagos-habituales";
import { traducirErrorRpc } from "@/lib/op";

// POST { empresa_id, periodo: "YYYY-MM", accion: "cerrar" | "reabrir" } — solo admin de la empresa (lo exige la función SQL).
export async function POST(req: Request) {
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Tu sesión venció. Volvé a ingresar." }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { empresa_id?: string; periodo?: string; accion?: string };
  const fecha = periodoAFecha(b.periodo);
  if (!b.empresa_id || !fecha || (b.accion !== "cerrar" && b.accion !== "reabrir")) return NextResponse.json({ error: "Faltan datos." }, { status: 400 });
  const { data, error } = await supabase.rpc(b.accion === "cerrar" ? "cerrar_mes" : "reabrir_mes", { p_empresa: b.empresa_id, p_periodo: fecha });
  const e = traducirErrorRpc(error);
  if (e) return NextResponse.json({ error: e.error }, { status: e.status });
  return NextResponse.json({ ok: true, resumen: data ?? null });
}
