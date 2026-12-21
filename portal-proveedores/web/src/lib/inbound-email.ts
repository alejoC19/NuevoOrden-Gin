import type { SupabaseClient } from "@supabase/supabase-js";
import { createHash, randomUUID } from "crypto";
import { leerFactura } from "./lectura";
import { pareceXml } from "./ingesta";

// Correo entrante (Postmark/Mailgun/Resend en JSON). Mismo pipeline que el portal: lectura → ingestar_factura (origen 'mail').
// Lo que no se puede ingresar solo queda en correos_entrantes para que una persona lo resuelva: nada se pierde.
const MAX = 3 * 1024 * 1024; // el webhook llega en base64 (+33 %) y Vercel corta el cuerpo en 4,5 MB
export interface Adjunto { nombre: string; tipo: string; bytes: Buffer }
export interface Correo { remitente: string; destinatarios: string[]; asunto: string; adjuntos: Adjunto[] }
type Obj = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Acepta el JSON de Postmark (From/To/Subject/Attachments[Name,Content,ContentType]) o un equivalente en minúsculas. */
export function normalizarCorreo(raw: unknown): Correo | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Obj;
  const pick = (...ks: string[]) => { for (const k of ks) if (r[k] !== undefined) return r[k]; return undefined; };
  const tos: string[] = [];
  const toFull = pick("ToFull", "to_full");
  if (Array.isArray(toFull)) for (const t of toFull) tos.push(str((t as Obj).Email ?? (t as Obj).email));
  const orig = str(pick("OriginalRecipient", "original_recipient")); if (orig) tos.push(orig);
  const to = pick("To", "to"); if (typeof to === "string") tos.push(...to.split(/[,;]/));
  const destinatarios = [...new Set(tos.map((t) => (t.match(/<([^>]+)>/)?.[1] ?? t).trim().toLowerCase()).filter(Boolean))];
  const adj = pick("Attachments", "attachments");
  const adjuntos: Adjunto[] = [];
  if (Array.isArray(adj)) for (const a of adj as Obj[]) {
    const contenido = str(a.Content ?? a.content);
    if (!contenido) continue;
    adjuntos.push({ nombre: str(a.Name ?? a.name ?? a.filename) || "adjunto", tipo: str(a.ContentType ?? a.content_type ?? a.contentType), bytes: Buffer.from(contenido, "base64") });
  }
  const remitente = str(pick("From", "from")) || str((pick("FromFull") as Obj | undefined)?.Email);
  if (!destinatarios.length && !adjuntos.length && !remitente) return null;
  return { remitente, destinatarios, asunto: str(pick("Subject", "subject")), adjuntos };
}

const esPdf = (b: Buffer) => b.subarray(0, 5).toString() === "%PDF-";
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const nombreSeguro = (n: string) => n.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80);
const hoyAR = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });

export interface ResultadoCorreo { correo_id: string; estado: "ingresado" | "pendiente"; facturas: string[]; motivos: string[] }

/** `sb` debe ser el cliente de servicio (no hay sesión de usuario en un webhook). */
export async function procesarCorreo(sb: SupabaseClient, c: Correo): Promise<ResultadoCorreo> {
  const correoId = randomUUID();
  const motivos: string[] = [];
  const facturas: string[] = [];
  const guardados: { nombre: string; path: string; tipo: string }[] = [];

  let empresa: { id: string; cuit: string | null } | null = null;
  if (c.destinatarios.length) {
    const { data } = await sb.from("empresas").select("id, cuit, email_ingreso, activa").eq("activa", true).not("email_ingreso", "is", null);
    empresa = (data ?? []).find((e) => c.destinatarios.includes(String(e.email_ingreso).toLowerCase())) ?? null;
  }

  const adj = c.adjuntos.filter((a) => a.bytes.length > 0 && a.bytes.length <= MAX);
  if (c.adjuntos.length > adj.length) motivos.push("Hay adjuntos vacíos o de más de 3 MB que se ignoraron (pedí al remitente que los suba por el portal).");
  const pdfs = adj.filter((a) => esPdf(a.bytes));
  const xmls = adj.filter((a) => !esPdf(a.bytes) && pareceXml(a.bytes));
  for (const [i, a] of [...pdfs, ...xmls].entries()) {
    const path = `mail/${correoId}/${i}-${nombreSeguro(a.nombre)}`;
    const { error } = await sb.storage.from("facturas").upload(path, a.bytes, { contentType: esPdf(a.bytes) ? "application/pdf" : "application/xml" });
    if (!error) guardados.push({ nombre: a.nombre, path, tipo: esPdf(a.bytes) ? "pdf" : "xml" });
  }
  if (!pdfs.length) motivos.push("El correo no trae ningún PDF.");

  for (const pdf of pdfs) {
    const xml = pdfs.length === 1 && xmls.length === 1 ? xmls[0] : null;
    const lec = await leerFactura({ pdf: new Uint8Array(pdf.bytes), xml: xml ? xml.bytes.toString("utf8") : null, cuitEmpresa: empresa?.cuit ?? null });
    const d = lec.datos;
    const etiqueta = pdf.nombre;
    if (lec.faltantes.length || !d.cuitEmisor || !d.tipoCbte || !d.puntoVenta || !d.numero || !d.fechaEmision || !d.total) { motivos.push(`${etiqueta}: no se pudieron leer ${lec.faltantes.join(", ") || "los datos"}.`); continue; }
    let emp = empresa;
    if (!emp && d.cuitReceptor) { const { data } = await sb.from("empresas").select("id, cuit").eq("cuit", d.cuitReceptor).eq("activa", true).maybeSingle(); emp = data; }
    if (!emp) { motivos.push(`${etiqueta}: no se pudo determinar la empresa (casilla de destino o CUIT receptor).`); continue; }
    const { data: prov } = await sb.from("proveedores").select("id, activo").eq("cuit", d.cuitEmisor).maybeSingle();
    if (!prov || !prov.activo) { motivos.push(`${etiqueta}: el CUIT emisor ${d.cuitEmisor} no es un proveedor habilitado.`); continue; }

    const [aaaa, mm] = hoyAR().split("-");
    const base = `${prov.id}/${emp.id}/${aaaa}/${mm}/${randomUUID()}`;
    const { error: eUp } = await sb.storage.from("facturas").upload(`${base}.pdf`, pdf.bytes, { contentType: "application/pdf" });
    if (eUp) { motivos.push(`${etiqueta}: no se pudo guardar el archivo.`); continue; }
    if (xml) await sb.storage.from("facturas").upload(`${base}.xml`, xml.bytes, { contentType: "application/xml" });
    const letra = d.letra ?? (["A", "B", "C", "M"].includes(d.tipoCbte) ? d.tipoCbte : "");
    const { data: r, error } = await sb.rpc("ingestar_factura", { p: {
      empresa_id: emp.id, proveedor_id: prov.id, origen: "mail", tipo_cbte: d.tipoCbte, letra, punto_venta: d.puntoVenta, numero: d.numero, fecha_emision: d.fechaEmision,
      cae: d.cae ?? "", neto: d.neto ?? 0, iva: d.iva ?? 0, percepciones: 0, otros_tributos: d.otrosTributos ?? 0, total: d.total, moneda: d.moneda ?? "ARS",
      observaciones_proveedor: c.asunto ? `[Mail] ${c.asunto}` : "[Mail]", pdf_path: `${base}.pdf`, xml_path: xml ? `${base}.xml` : "", hash_pdf: sha(pdf.bytes), hash_xml: xml ? sha(xml.bytes) : "",
      cuit_emisor: d.cuitEmisor, confianza_ocr: lec.confianza } });
    if (error) { await sb.storage.from("facturas").remove([`${base}.pdf`, `${base}.xml`]); motivos.push(`${etiqueta}: ${error.message}`); continue; }
    const res = r as { id: string; estado: string };
    if (res.estado === "duplicada") await sb.storage.from("facturas").remove([`${base}.pdf`, `${base}.xml`]);
    facturas.push(res.id);
  }

  // Pista para quien resuelve el correo: ¿el remitente es de un proveedor conocido? (no cambia nada del ingreso)
  if (motivos.length) {
    const mail = (c.remitente.match(/[^\s<>"]+@[^\s<>"]+/)?.[0] ?? "").toLowerCase();
    if (mail) {
      const { data: rem } = await sb.from("remitentes_proveedor").select("proveedor_nombre, confirmado").eq("email", mail).maybeSingle();
      if (rem) motivos.push(`Remitente conocido: ${rem.proveedor_nombre}${rem.confirmado ? "" : " (sin confirmar)"}.`);
    }
  }
  const estado = facturas.length && !motivos.length ? "ingresado" : "pendiente";
  await sb.from("correos_entrantes").insert({ id: correoId, empresa_id: empresa?.id ?? null, remitente: c.remitente.slice(0, 300), destinatario: c.destinatarios.join(", ").slice(0, 300), asunto: c.asunto.slice(0, 300),
    estado, motivo: motivos.join(" ") || null, factura_id: facturas[0] ?? null, adjuntos: guardados });
  return { correo_id: correoId, estado, facturas, motivos };
}
