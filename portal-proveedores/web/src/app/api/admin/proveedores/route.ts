import { NextResponse } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { leerProveedoresCsv } from "@/lib/csv";
import { esBackoffice } from "@/lib/auth";

async function esAdmin() {
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  return (await esBackoffice(supabase, user)) ? supabase : null;
}

// POST { csv, invitar }: importa/actualiza proveedores por CUIT y (opcional) manda las invitaciones.
export async function POST(req: Request) {
  const supabase = await esAdmin();
  if (!supabase) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const { csv, invitar } = (await req.json()) as { csv: string; invitar: boolean };
  const { validas, errores } = leerProveedoresCsv(csv);
  if (!validas.length) return NextResponse.json({ importados: 0, invitados: 0, errores, fallas: [] });

  // upsert por CUIT: no pisa concepto/CC ya cargados si el CSV viene vacío
  const { data: existentes } = await supabase.from("proveedores").select("cuit, concepto_default, centro_costo_default, dias_pago").in("cuit", validas.map((v) => v.cuit));
  const prev = new Map((existentes ?? []).map((p) => [p.cuit, p]));
  const filas = validas.map((v) => ({ ...v, dias_pago: v.dias_pago ?? prev.get(v.cuit)?.dias_pago ?? 0,
    concepto_default: v.concepto_default ?? prev.get(v.cuit)?.concepto_default ?? null,
    centro_costo_default: v.centro_costo_default ?? prev.get(v.cuit)?.centro_costo_default ?? null }));
  const { data: guardados, error } = await supabase.from("proveedores").upsert(filas, { onConflict: "cuit" }).select("id, cuit, email");
  if (error) return NextResponse.json({ error: "No se pudieron guardar los proveedores: " + error.message }, { status: 500 });

  const fallas: { cuit: string; motivo: string }[] = [];
  let invitados = 0;
  if (invitar) {
    const admin = crearClienteAdmin();
    const { data: yaTienen } = await supabase.from("usuarios_proveedor").select("proveedor_id");
    const con = new Set((yaTienen ?? []).map((u) => u.proveedor_id));
    for (const p of guardados ?? []) {
      if (con.has(p.id)) continue;
      const { data, error: e } = await admin.auth.admin.inviteUserByEmail(p.email);
      if (e || !data.user) { fallas.push({ cuit: p.cuit, motivo: e?.message ?? "No se pudo invitar" }); continue; }
      const { error: e2 } = await admin.from("usuarios_proveedor").insert({ auth_user_id: data.user.id, proveedor_id: p.id });
      if (e2) fallas.push({ cuit: p.cuit, motivo: e2.message }); else invitados++;
    }
  }
  return NextResponse.json({ importados: guardados?.length ?? 0, invitados, errores, fallas });
}
