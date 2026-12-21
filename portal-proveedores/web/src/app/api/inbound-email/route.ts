import { NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { normalizarCorreo, procesarCorreo } from "@/lib/inbound-email";

export const maxDuration = 60;
const igual = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

// Webhook del proveedor de correo entrante. Se autentica con INBOUND_EMAIL_SECRET (?secret=… o cabecera x-inbound-secret).
export async function POST(req: Request) {
  const secreto = process.env.INBOUND_EMAIL_SECRET;
  const dado = new URL(req.url).searchParams.get("secret") ?? req.headers.get("x-inbound-secret") ?? "";
  if (!secreto || !igual(dado, secreto)) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const correo = normalizarCorreo(await req.json().catch(() => null));
  if (!correo) return NextResponse.json({ error: "Correo inválido" }, { status: 400 });
  try {
    const r = await procesarCorreo(crearClienteAdmin(), correo);
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Error" }, { status: 500 });
  }
}
