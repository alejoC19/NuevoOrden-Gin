import { NextResponse } from "next/server";
import { createHash, randomUUID } from "crypto";
import { crearClienteServidor } from "@/lib/supabase/server";
import { contextoPuede, obtenerContexto } from "@/lib/auth";
import { validarFactura, validarCae } from "@/lib/validaciones";
import type { TipoCbte } from "@/lib/qr";
import { parseAfipXml } from "@/lib/parse-afip-xml";

const MAX = 4 * 1024 * 1024; // Vercel corta el cuerpo en 4,5 MB
const TIPOS = ["A", "B", "C", "M", "NC", "ND"];
const LETRAS = ["A", "B", "C", "M"];
const num = (v: FormDataEntryValue | null) => Number(String(v ?? "").replace(/\./g, "").replace(",", ".") || NaN);
const numDirecto = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim(); return s === "" ? 0 : Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s); };
const bad = (errores: string[], status = 400, extra: object = {}) => NextResponse.json({ errores, ...extra }, { status });
const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");

/** ¿Parece un XML? (descarta basura renombrada a .xml; el parseo de verdad es de la Fase 3) */
export const pareceXml = (b: Buffer) => b.toString("utf8", 0, 200).replace(/^\uFEFF/, "").trimStart().startsWith("<");

/**
 * Ingesta de una factura por el portal (multipart: pdf [+ xml] + datos).
 * Valida empresa y proveedor, calcula SHA-256, guarda en Storage y llama a ingestar_factura(),
 * que deduplica y decide el estado (subida / en_revision / duplicada). El proveedor sube la suya;
 * el back office (operar) puede cargarla en nombre de un proveedor con `proveedor_id`.
 */
export async function subirFactura(req: Request) {
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return bad(["Tu sesión venció. Volvé a ingresar."], 401);

  const fd = await req.formData();
  const pdf = fd.get("pdf");
  if (!(pdf instanceof File)) return bad(["Falta el PDF."]);
  if (pdf.size > MAX) return bad(["El PDF supera el máximo de 4 MB."]);
  const bytes = Buffer.from(await pdf.arrayBuffer());
  if (bytes.subarray(0, 5).toString() !== "%PDF-") return bad(["El archivo no es un PDF válido."]);

  const xmlFile = fd.get("xml");
  let xmlBytes: Buffer | null = null;
  if (xmlFile instanceof File && xmlFile.size > 0) {
    if (xmlFile.size > MAX) return bad(["El XML supera el máximo de 4 MB."]);
    xmlBytes = Buffer.from(await xmlFile.arrayBuffer());
    if (!pareceXml(xmlBytes)) return bad(["El archivo XML no es válido."]);
  }

  const tipo = String(fd.get("tipo_cbte"));
  if (!TIPOS.includes(tipo)) return bad(["Tipo de comprobante inválido."]);
  const letra = LETRAS.includes(tipo) ? tipo : String(fd.get("letra"));
  if (!LETRAS.includes(letra)) return bad(["Indicá la letra del comprobante (A, B, C o M)."]);

  // Proveedor: el propio (la RLS deja ver solo su ficha) o, si es back office, el que indique `proveedor_id`
  const ctx = await obtenerContexto(supabase, user);
  const backoffice = contextoPuede(ctx, "operar");
  const provId = String(fd.get("proveedor_id") || "");
  const { data: prov } = backoffice
    ? (provId ? await supabase.from("proveedores").select("id, cuit, activo").eq("id", provId).maybeSingle() : { data: null })
    : await supabase.from("proveedores").select("id, cuit, activo").maybeSingle();
  if (!prov) return bad([backoffice ? "Elegí el proveedor." : "Tu usuario no está habilitado para subir facturas. Contactá a Compras."], backoffice ? 400 : 403);
  if (!prov.activo) return bad(["Tu usuario no está habilitado para subir facturas. Contactá a Compras."], 403);
  const { data: emp } = await supabase.from("empresas").select("id, cuit, activa").eq("id", String(fd.get("empresa_id"))).maybeSingle();
  if (!emp || !emp.activa) return bad(["Elegí una empresa válida."]);
  const { data: conf } = await supabase.from("configuracion").select("valor").eq("clave", "tolerancia_redondeo").maybeSingle();

  const datos = {
    tipoCbte: tipo as TipoCbte, puntoVenta: num(fd.get("punto_venta")), numero: num(fd.get("numero")),
    fechaEmision: String(fd.get("fecha_emision")), neto: numDirecto(fd.get("neto")), iva: numDirecto(fd.get("iva")),
    percepciones: numDirecto(fd.get("percepciones")), otrosTributos: numDirecto(fd.get("otros_tributos")), total: numDirecto(fd.get("total")),
    cuitEmisor: String(fd.get("cuit_emisor") || "") || null, cuitReceptor: String(fd.get("cuit_receptor") || "") || null,
  };
  // XML de ARCA: si es legible se cruza con lo cargado (que no lo hayan "corregido" a mano) y da confianza 100
  let confianza: number | null = null;
  if (xmlBytes) {
    const rx = parseAfipXml(xmlBytes.toString("utf8"), Number(conf?.valor ?? 1));
    if (rx.ok) {
      const x = rx.datos;
      const dif: string[] = [];
      if (x.puntoVenta !== datos.puntoVenta || x.numero !== datos.numero) dif.push("el número de comprobante");
      if (Math.abs((x.total ?? 0) - datos.total) > Number(conf?.valor ?? 1)) dif.push("el total");
      if (x.cuitEmisor !== prov.cuit) dif.push("el CUIT del emisor");
      if (dif.length) return bad([`El XML no coincide con los datos cargados: difiere ${dif.join(", ")}.`]);
      datos.cuitEmisor ??= x.cuitEmisor ?? null; datos.cuitReceptor ??= x.cuitReceptor ?? null;
      confianza = rx.confianza;
    }
  }
  if (confianza === null) { const o = String(fd.get("origen")); confianza = o === "qr" ? 100 : o === "texto" ? 85 : null; } // texto del PDF: siempre se revisa
  const errores = validarFactura(datos, {
    cuitProveedor: prov.cuit, cuitEmpresa: emp.cuit,
    hoy: new Date().toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" }),
    tolerancia: Number(conf?.valor ?? 1),
  });
  if (errores.length) return bad(errores);
  await validarCae(String(fd.get("cae") || ""), datos);

  // Percepciones por tipo leídas del PDF (sugerencia para Compras): solo si son válidas y suman lo declarado
  let percProveedor: { tipo: string; importe: number }[] | null = null;
  try {
    const raw = JSON.parse(String(fd.get("percepciones_detalle") || "null"));
    if (Array.isArray(raw) && raw.length <= 3 && raw.every((p) => ["IVA", "IIBB_CABA", "GANANCIAS"].includes(p?.tipo) && Number.isFinite(p?.importe) && p.importe >= 0)
        && Math.abs(raw.reduce((a: number, p: { importe: number }) => a + p.importe, 0) - datos.percepciones) <= 1) percProveedor = raw;
  } catch { /* sin detalle */ }

  // Storage: {proveedor_id}/{empresa_id}/{aaaa}/{mm}/{uuid}.pdf  (la primera carpeta es la que mira la RLS del bucket)
  const [aaaa, mm] = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" }).split("-");
  const base = `${prov.id}/${emp.id}/${aaaa}/${mm}/${randomUUID()}`;
  const hash = sha256(bytes);
  const subidos: string[] = [];
  const { error: errUp } = await supabase.storage.from("facturas").upload(`${base}.pdf`, bytes, { contentType: "application/pdf" });
  if (errUp) return bad(["No se pudo guardar el PDF. Probá de nuevo."], 500);
  subidos.push(`${base}.pdf`);
  if (xmlBytes) {
    const { error: e } = await supabase.storage.from("facturas").upload(`${base}.xml`, xmlBytes, { contentType: "application/xml" });
    if (e) { await supabase.storage.from("facturas").remove(subidos); return bad(["No se pudo guardar el XML. Probá de nuevo."], 500); }
    subidos.push(`${base}.xml`);
  }

  const manual = String(fd.get("origen")) === "manual";
  const obs = [manual ? "[Carga manual: sin QR ni texto legible]" : "", String(fd.get("observaciones") || "")].filter(Boolean).join(" ") || null;
  const { data: r, error } = await supabase.rpc("ingestar_factura", {
    p: {
      empresa_id: emp.id, proveedor_id: prov.id, origen: "portal", tipo_cbte: tipo, letra,
      punto_venta: datos.puntoVenta, numero: datos.numero, fecha_emision: datos.fechaEmision, cae: String(fd.get("cae") || ""),
      neto: datos.neto, iva: datos.iva, percepciones: datos.percepciones, otros_tributos: datos.otrosTributos, total: datos.total,
      nro_orden_compra: String(fd.get("nro_orden_compra") || ""), observaciones_proveedor: obs,
      pdf_path: `${base}.pdf`, xml_path: xmlBytes ? `${base}.xml` : "", hash_pdf: hash, hash_xml: xmlBytes ? sha256(xmlBytes) : "",
      cuit_emisor: datos.cuitEmisor ?? "", percepciones_proveedor: percProveedor, confianza_ocr: confianza ?? "",
    },
  });
  if (error) {
    await supabase.storage.from("facturas").remove(subidos);
    if (error.code === "23505") return bad(["Esta factura ya fue cargada (mismo tipo, punto de venta y número)."], 409);
    if (error.code === "42501") return bad(["No tenés permiso para cargar esta factura."], 403);
    if (error.code === "P0001") return bad([error.message], 400);
    return bad(["No se pudo registrar la factura. Probá de nuevo."], 500);
  }

  const res = r as { id: string; estado: string; motivo: string | null; duplicada_de: string | null };
  if (res.estado === "duplicada") {
    // El registro queda (auditoría) pero apunta al archivo original: los recién subidos sobran
    await supabase.storage.from("facturas").remove(subidos);
    const { data: orig } = res.duplicada_de ? await supabase.from("facturas").select("hash_pdf").eq("id", res.duplicada_de).maybeSingle() : { data: null };
    return bad([orig?.hash_pdf === hash ? "Ya subiste este mismo PDF." : "Esta factura ya fue cargada (mismo tipo, punto de venta y número)."], 409, { estado: "duplicada", id: res.id });
  }
  return NextResponse.json({ ok: true, id: res.id, estado: res.estado, motivo: res.motivo });
}
