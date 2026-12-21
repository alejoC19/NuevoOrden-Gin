import { NextResponse } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";
import { leerFactura } from "@/lib/lectura";
import { pareceXml } from "@/lib/ingesta";

const MAX = 4 * 1024 * 1024; // Vercel corta el cuerpo en 4,5 MB

// POST multipart: xml y/o pdf (+ empresa_id opcional). Devuelve los datos leídos, la fuente (xml / pdf_texto / ocr) y la confianza.
// No guarda nada: sirve para precargar el formulario. La decisión de estado la toma ingestar_factura() al enviar.
export async function POST(req: Request) {
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Tu sesión venció. Volvé a ingresar." }, { status: 401 });
  const fd = await req.formData();
  const pdf = fd.get("pdf"), xml = fd.get("xml");
  let pdfBytes: Uint8Array | null = null, xmlTexto: string | null = null;
  if (pdf instanceof File && pdf.size > 0) {
    if (pdf.size > MAX) return NextResponse.json({ error: "El PDF supera el máximo de 4 MB." }, { status: 400 });
    pdfBytes = new Uint8Array(await pdf.arrayBuffer());
    if (Buffer.from(pdfBytes.subarray(0, 5)).toString() !== "%PDF-") return NextResponse.json({ error: "El archivo no es un PDF válido." }, { status: 400 });
  }
  if (xml instanceof File && xml.size > 0) {
    if (xml.size > MAX) return NextResponse.json({ error: "El XML supera el máximo de 4 MB." }, { status: 400 });
    const b = Buffer.from(await xml.arrayBuffer());
    if (!pareceXml(b)) return NextResponse.json({ error: "El archivo XML no es válido." }, { status: 400 });
    xmlTexto = b.toString("utf8");
  }
  if (!pdfBytes && !xmlTexto) return NextResponse.json({ error: "Falta el PDF o el XML." }, { status: 400 });
  const empresaId = String(fd.get("empresa_id") || "");
  const { data: emp } = empresaId ? await supabase.from("empresas").select("cuit").eq("id", empresaId).maybeSingle() : { data: null };
  return NextResponse.json(await leerFactura({ pdf: pdfBytes, xml: xmlTexto, cuitEmpresa: emp?.cuit ?? null }));
}
