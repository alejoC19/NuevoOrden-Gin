import { NextResponse } from "next/server";
import { createHash, randomUUID } from "crypto";
import { crearClienteServidor } from "@/lib/supabase/server";
import { validarFactura, validarCae } from "@/lib/validaciones";
import type { TipoCbte } from "@/lib/qr";

const MAX = 5 * 1024 * 1024;
const TIPOS = ["A", "B", "C", "M", "NC", "ND"];
const num = (v: FormDataEntryValue | null) => Number(String(v ?? "").replace(/\./g, "").replace(",", ".") || NaN);
const numDirecto = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim(); return s === "" ? 0 : Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s); };
const bad = (errores: string[], status = 400) => NextResponse.json({ errores }, { status });

export async function POST(req: Request) {
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return bad(["Tu sesión venció. Volvé a ingresar."], 401);

  const fd = await req.formData();
  const pdf = fd.get("pdf");
  if (!(pdf instanceof File)) return bad(["Falta el PDF."]);
  if (pdf.size > MAX) return bad(["El PDF supera el máximo de 5 MB."]);
  const bytes = Buffer.from(await pdf.arrayBuffer());
  if (bytes.subarray(0, 5).toString() !== "%PDF-") return bad(["El archivo no es un PDF válido."]);

  const tipo = String(fd.get("tipo_cbte"));
  if (!TIPOS.includes(tipo)) return bad(["Tipo de comprobante inválido."]);

  const LETRAS = ["A", "B", "C", "M"];
  const letra = LETRAS.includes(tipo) ? tipo : String(fd.get("letra"));
  if (!LETRAS.includes(letra)) return bad(["Indicá la letra del comprobante (A, B, C o M)."]);

  // RLS: el proveedor solo ve su propia ficha
  const { data: prov } = await supabase.from("proveedores").select("id, cuit, activo").maybeSingle();
  if (!prov || !prov.activo) return bad(["Tu usuario no está habilitado para subir facturas. Contactá a Compras."], 403);
  const { data: emp } = await supabase.from("empresas").select("id, cuit").eq("id", String(fd.get("empresa_id"))).maybeSingle();
  if (!emp) return bad(["Elegí una empresa válida."]);
  const { data: conf } = await supabase.from("configuracion").select("valor").eq("clave", "tolerancia_redondeo").maybeSingle();

  const datos = {
    tipoCbte: tipo as TipoCbte, puntoVenta: num(fd.get("punto_venta")), numero: num(fd.get("numero")),
    fechaEmision: String(fd.get("fecha_emision")), neto: numDirecto(fd.get("neto")), iva: numDirecto(fd.get("iva")),
    percepciones: numDirecto(fd.get("percepciones")), otrosTributos: numDirecto(fd.get("otros_tributos")), total: numDirecto(fd.get("total")),
    cuitEmisor: String(fd.get("cuit_emisor") || "") || null, cuitReceptor: String(fd.get("cuit_receptor") || "") || null,
  };
  const errores = validarFactura(datos, {
    cuitProveedor: prov.cuit, cuitEmpresa: emp.cuit,
    hoy: new Date().toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" }),
    tolerancia: Number(conf?.valor ?? 1),
  });
  if (errores.length) return bad(errores);
  await validarCae(String(fd.get("cae") || ""), datos);

  const hash = createHash("sha256").update(bytes).digest("hex");
  const { data: dupHash } = await supabase.from("facturas").select("id").eq("hash_pdf", hash).neq("estado", "rechazada").limit(1);
  if (dupHash?.length) return bad(["Ya subiste este mismo PDF."], 409);

  const ruta = `${prov.id}/${randomUUID()}.pdf`;
  const { error: errUp } = await supabase.storage.from("facturas").upload(ruta, bytes, { contentType: "application/pdf" });
  if (errUp) return bad(["No se pudo guardar el PDF. Probá de nuevo."], 500);

  // Percepciones por tipo leídas del PDF (sugerencia para Compras): solo si son válidas y suman lo declarado
  let percProveedor: { tipo: string; importe: number }[] | null = null;
  try {
    const raw = JSON.parse(String(fd.get("percepciones_detalle") || "null"));
    if (Array.isArray(raw) && raw.length <= 3 && raw.every((p) => ["IVA", "IIBB_CABA", "GANANCIAS"].includes(p?.tipo) && Number.isFinite(p?.importe) && p.importe >= 0)
        && Math.abs(raw.reduce((a: number, p: { importe: number }) => a + p.importe, 0) - datos.percepciones) <= 1) percProveedor = raw;
  } catch { /* sin detalle */ }

  const manual = String(fd.get("origen")) === "manual";
  const obs = [manual ? "[Carga manual: sin QR ni texto legible]" : "", String(fd.get("observaciones") || "")].filter(Boolean).join(" ") || null;
  const { error } = await supabase.from("facturas").insert({
    proveedor_id: prov.id, empresa_id: emp.id, tipo_cbte: tipo, letra, punto_venta: datos.puntoVenta, numero: datos.numero,
    fecha_emision: datos.fechaEmision, cae: String(fd.get("cae") || "") || null,
    neto: datos.neto, iva: datos.iva, percepciones: datos.percepciones, otros_tributos: datos.otrosTributos, total: datos.total,
    nro_orden_compra: String(fd.get("nro_orden_compra") || "") || null, observaciones_proveedor: obs,
    pdf_path: ruta, hash_pdf: hash, percepciones_proveedor: percProveedor,
  });
  if (error) {
    await supabase.storage.from("facturas").remove([ruta]);
    if (error.code === "23505") return bad(["Esta factura ya fue cargada (mismo tipo, punto de venta y número)."], 409);
    return bad(["No se pudo registrar la factura. Probá de nuevo."], 500);
  }
  return NextResponse.json({ ok: true });
}
