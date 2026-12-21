import { NextResponse } from "next/server";
import { crearClienteAdmin } from "@/lib/supabase/admin";

// Cron diario (8:00 hora de Argentina): regenera las alertas de vencimiento (vencidas, 7, 15 y 30 días). Autenticado con CRON_SECRET.
export async function GET(req: Request) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || req.headers.get("authorization") !== `Bearer ${secreto}`) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { data, error } = await crearClienteAdmin().rpc("generar_alertas");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, alertas: data });
}
