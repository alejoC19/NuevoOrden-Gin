import { NextResponse } from "next/server";
import { crearClienteAdmin } from "@/lib/supabase/admin";

// Cron mensual (día 1): genera los pagos programados del mes para todas las empresas. Vercel envía Authorization: Bearer CRON_SECRET.
export async function GET(req: Request) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || req.headers.get("authorization") !== `Bearer ${secreto}`) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const hoy = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });
  const { data, error } = await crearClienteAdmin().rpc("generar_pagos_mes", { p_periodo: hoy.slice(0, 7) + "-01" });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, periodo: hoy.slice(0, 7), generados: data });
}
