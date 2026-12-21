// Pipeline de lectura automática: XML primero (100 % fiable), después el texto del PDF y, si hay proveedor, OCR.
// Devuelve los datos, de dónde salieron, una confianza 0-100 y qué falta. La regla "confianza < 90 o faltan datos →
// en_revision" la aplica ingestar_factura() en la base.
import { parseAfipXml, type DatosXml } from "./parse-afip-xml";
import { extraerDatosDeTexto } from "./texto";
import { textoDePdf } from "./lector-pdf-servidor";
import { obtenerOcr, type ProveedorOcr } from "./ocr";

export type DatosLeidos = DatosXml;
export type Fuente = "xml" | "pdf_texto" | "ocr" | "ninguna";
export interface Lectura { fuente: Fuente; confianza: number; datos: Partial<DatosLeidos>; faltantes: string[]; aviso?: string }
export interface EntradaLectura { pdf?: Uint8Array | null; xml?: string | null; cuitEmpresa?: string | null; ocr?: ProveedorOcr | null }

const CONFIANZA_TEXTO = 85; // por debajo de 90: el texto de un PDF siempre se revisa a mano
const REQ: [keyof DatosLeidos, string][] = [["cuitEmisor", "CUIT del emisor"], ["puntoVenta", "punto de venta"], ["numero", "número"], ["fechaEmision", "fecha de emisión"], ["total", "total"]];
const faltan = (d: Partial<DatosLeidos>) => REQ.filter(([k]) => d[k] === undefined || d[k] === null).map(([, n]) => n);

export async function leerFactura({ pdf, xml, cuitEmpresa, ocr = obtenerOcr() }: EntradaLectura): Promise<Lectura> {
  let aviso: string | undefined;
  // 1) XML
  if (xml) {
    const r = parseAfipXml(xml);
    if (r.ok) return { fuente: "xml", confianza: r.confianza, datos: r.datos, faltantes: [] };
    aviso = r.error ?? "El XML está incompleto; se probó con el PDF.";
  }
  if (!pdf) return { fuente: "ninguna", confianza: 0, datos: {}, faltantes: REQ.map(([, n]) => n), aviso };

  // 2) Texto del PDF
  let texto = "";
  try { texto = await textoDePdf(pdf); } catch { aviso = (aviso ? aviso + " " : "") + "No se pudo leer el texto del PDF."; }
  if (texto.trim().length > 20) {
    const t = extraerDatosDeTexto(texto);
    const d: Partial<DatosLeidos> = {};
    d.cuitEmisor = t.cuits.find((c) => c !== cuitEmpresa);
    d.cuitReceptor = cuitEmpresa && t.cuits.includes(cuitEmpresa) ? cuitEmpresa : null;
    if (t.puntoVenta) d.puntoVenta = t.puntoVenta;
    if (t.numero) d.numero = t.numero;
    if (t.fechaEmision) d.fechaEmision = t.fechaEmision;
    if (t.total) d.total = t.total;
    if (t.cae) d.cae = t.cae;
    if (t.tipo) { d.tipoCbte = t.tipo; d.letra = t.tipo; }
    if (t.neto !== undefined) d.neto = t.neto;
    if (t.iva !== undefined) d.iva = t.iva;
    if (t.otrosTributos !== undefined) d.otrosTributos = t.otrosTributos;
    const f = faltan(d);
    if (!f.length) return { fuente: "pdf_texto", confianza: CONFIANZA_TEXTO, datos: d, faltantes: [], aviso };
    // 3) OCR para completar lo que falta
    const viaOcr = ocr ? await ocr.leer(pdf, "application/pdf").catch(() => null) : null;
    if (viaOcr) { const m = { ...d, ...viaOcr.datos }; return { fuente: "ocr", confianza: Math.min(viaOcr.confianza, CONFIANZA_TEXTO), datos: m, faltantes: faltan(m), aviso }; }
    return { fuente: "pdf_texto", confianza: Math.max(20, CONFIANZA_TEXTO - 15 * f.length), datos: d, faltantes: f, aviso };
  }

  // PDF sin texto (escaneado): solo OCR
  const viaOcr = ocr ? await ocr.leer(pdf, "application/pdf").catch(() => null) : null;
  if (viaOcr) return { fuente: "ocr", confianza: viaOcr.confianza, datos: viaOcr.datos, faltantes: faltan(viaOcr.datos), aviso };
  return { fuente: "ninguna", confianza: 0, datos: {}, faltantes: REQ.map(([, n]) => n),
    aviso: (aviso ? aviso + " " : "") + "El PDF no tiene texto (¿escaneado?) y no hay OCR configurado: queda para revisión manual." };
}
