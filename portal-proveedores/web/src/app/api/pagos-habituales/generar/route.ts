import { NextResponse } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";
import { periodoAFecha } from "@/lib/pagos-habituales";

// POST { periodo: "YYYY-MM", empresa_id? }: genera (idempotente) los pagos programados del mes.
export async function POST(req: Request) {
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Tu sesión venció. Volvé a ingresar." }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { periodo?: string; empresa_id?: string };
  const fecha = periodoAFecha(b.periodo);
  if (!fecha) return NextResponse.json({ error: "El período no es válido." }, { status: 400 });
  const { data, error } = await supabase.rpc("generar_pagos_mes", { p_periodo: fecha, p_empresa: b.empresa_id || null });
  if (error) return NextResponse.json({ error: "No se pudo generar el mes." }, { status: 500 });
  return NextResponse.json({ ok: true, generados: data });
}
