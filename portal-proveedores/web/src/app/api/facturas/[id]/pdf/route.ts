import { NextResponse } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";

// Abre el PDF de una factura con un link firmado de 60 segundos.
// RLS decide quién puede: el proveedor ve solo las suyas; el admin, todas.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await crearClienteServidor();
  const { data: f } = await supabase.from("facturas").select("pdf_path").eq("id", id).maybeSingle();
  if (!f) return NextResponse.json({ error: "No encontramos la factura." }, { status: 404 });
  const { data, error } = await supabase.storage.from("facturas").createSignedUrl(f.pdf_path, 60);
  if (error || !data) return NextResponse.json({ error: "No pudimos abrir el PDF." }, { status: 500 });
  return NextResponse.redirect(data.signedUrl);
}
