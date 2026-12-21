// Parser del XML de un comprobante electrónico AFIP/ARCA (fast-xml-parser).
// SUPUESTO: no hay un XML de muestra en el repo. Se aceptan los nombres de campo del WSFE (CbteTipo, PtoVta, CbteDesde,
// CbteFch, ImpTotal, ImpNeto, ImpIVA, ImpTrib, ImpTotConc, CAE, CAEFchVto, DocTipo/DocNro, MonId) y variantes comunes
// (Emisor/Receptor/CUIT, PuntoVenta, Numero, Fecha, Total…), sin distinguir mayúsculas ni prefijos de namespace.
// Con un XML real de los proveedores se ajustan los alias en ALIAS (y se agrega el XML a tests/fixtures).
import { XMLParser } from "fast-xml-parser";
import { LETRAS_ARCA, TIPOS_ARCA, type Letra, type TipoCbte } from "./qr";

export interface DatosXml {
  cuitEmisor: string; cuitReceptor: string | null; tipoCbte: TipoCbte; letra: Letra; puntoVenta: number; numero: number;
  fechaEmision: string; neto: number | null; iva: number | null; otrosTributos: number | null; noGravado: number | null;
  total: number; moneda: string; cae: string | null; caeVto: string | null;
}
export interface ResultadoXml { ok: boolean; datos: Partial<DatosXml>; faltantes: string[]; confianza: number; error?: string }

const ALIAS = {
  tipo: ["cbtetipo", "tipocomprobante", "tipocmp", "codigotipocomprobante", "tipocbte"],
  ptoVta: ["ptovta", "puntoventa", "puntodeventa"],
  numero: ["cbtedesde", "nrocomprobante", "nrocmp", "numerocomprobante", "nrocbte", "numero"],
  fecha: ["cbtefch", "fechaemision", "fechacomprobante", "fechacbte", "fecha"],
  total: ["imptotal", "importetotal", "total"],
  neto: ["impneto", "importeneto", "netogravado", "neto"],
  iva: ["impiva", "importeiva", "iva"],
  tributos: ["imptrib", "importetributos", "tributos"],
  noGravado: ["imptotconc", "importenogravado", "nogravado"],
  cae: ["cae", "codautorizacion", "codaut"],
  caeVto: ["caefchvto", "fechavtocae", "fechavencimientocae", "vtocae"],
  cuitEmisor: ["cuitemisor", "cuit"],
  cuitReceptor: ["cuitreceptor", "cuitcliente", "nrodocreceptor"],
  moneda: ["monid", "moneda", "codigomoneda"],
} as const;

const norm = (k: string) => k.replace(/^@_/, "").toLowerCase();
type Nodo = unknown;

/** Primer valor (en profundidad) cuya clave esté en `claves`; mira las claves de más a menos prioritaria. */
function buscar(nodo: Nodo, claves: readonly string[]): string | undefined {
  for (const clave of claves) {
    const r = buscarUna(nodo, clave);
    if (r !== undefined) return r;
  }
  return undefined;
}
function buscarUna(nodo: Nodo, clave: string): string | undefined {
  if (Array.isArray(nodo)) { for (const x of nodo) { const r = buscarUna(x, clave); if (r !== undefined) return r; } return undefined; }
  if (nodo && typeof nodo === "object") {
    const o = nodo as Record<string, Nodo>;
    for (const [k, v] of Object.entries(o)) if (norm(k) === clave && (typeof v === "string" || typeof v === "number") && String(v).trim() !== "") return String(v).trim();
    for (const v of Object.values(o)) { const r = buscarUna(v, clave); if (r !== undefined) return r; }
  }
  return undefined;
}
/** Sub-árbol de una sección (ej. «Emisor»), para no confundir el CUIT del emisor con el del receptor. */
function seccion(nodo: Nodo, nombres: string[]): Nodo | undefined {
  if (Array.isArray(nodo)) { for (const x of nodo) { const r = seccion(x, nombres); if (r !== undefined) return r; } return undefined; }
  if (nodo && typeof nodo === "object") {
    for (const [k, v] of Object.entries(nodo as Record<string, Nodo>)) if (nombres.includes(norm(k)) && v && typeof v === "object") return v;
    for (const v of Object.values(nodo as Record<string, Nodo>)) { const r = seccion(v, nombres); if (r !== undefined) return r; }
  }
  return undefined;
}

/** «1210.50», «1.210,50» y «1210,5» → número; null si no es un número. */
export function aNumero(s: string | undefined): number | null {
  if (s === undefined) return null;
  let t = s.trim();
  if (t.includes(",") && t.includes(".")) t = t.replace(/\./g, "").replace(",", ".");
  else if (t.includes(",")) t = t.replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
/** AAAAMMDD, AAAA-MM-DD[Thh:mm…] o DD/MM/AAAA → AAAA-MM-DD; null si no es una fecha válida. */
export function aFecha(s: string | undefined): string | null {
  if (!s) return null;
  const t = s.trim();
  let m = /^(\d{4})(\d{2})(\d{2})$/.exec(t) ?? /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  let y: string, mo: string, d: string;
  if (m) [, y, mo, d] = m; else if ((m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t))) [, d, mo, y] = m; else return null;
  const iso = `${y}-${mo}-${d}`;
  const f = new Date(iso + "T00:00:00Z");
  return Number.isNaN(f.getTime()) || f.toISOString().slice(0, 10) !== iso ? null : iso;
}
const cuit = (s: string | undefined) => { const d = (s ?? "").replace(/\D/g, ""); return d.length >= 8 && d.length <= 11 ? d.padStart(11, "0") : null; };

const REQUERIDOS: [keyof DatosXml, string][] = [["cuitEmisor", "CUIT del emisor"], ["tipoCbte", "tipo de comprobante"], ["puntoVenta", "punto de venta"],
  ["numero", "número"], ["fechaEmision", "fecha de emisión"], ["total", "total"]];

export function parseAfipXml(xml: string, tolerancia = 1): ResultadoXml {
  let arbol: unknown;
  try {
    arbol = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", removeNSPrefix: true, parseTagValue: false, parseAttributeValue: false, trimValues: true }).parse(xml);
  } catch (e) {
    return { ok: false, datos: {}, faltantes: REQUERIDOS.map(([, n]) => n), confianza: 0, error: "El XML no se pudo leer: " + (e as Error).message };
  }
  if (!arbol || typeof arbol !== "object" || !Object.keys(arbol as object).filter((k) => k !== "?xml").length)
    return { ok: false, datos: {}, faltantes: REQUERIDOS.map(([, n]) => n), confianza: 0, error: "El XML está vacío." };

  const d: Partial<DatosXml> = {};
  const codTipo = aNumero(buscar(arbol, ALIAS.tipo));
  if (codTipo !== null && TIPOS_ARCA[codTipo]) { d.tipoCbte = TIPOS_ARCA[codTipo]; d.letra = LETRAS_ARCA[codTipo]; }
  const secEmisor = seccion(arbol, ["emisor", "proveedor", "vendedor"]);
  const secReceptor = seccion(arbol, ["receptor", "cliente", "comprador"]);
  d.cuitEmisor = cuit(buscar(secEmisor ?? arbol, ["cuitemisor", "cuit"])) ?? undefined;
  const docTipo = aNumero(buscar(arbol, ["doctipo", "tipodocreceptor"]));
  d.cuitReceptor = cuit(buscar(secReceptor ?? {}, ["cuitreceptor", "cuit", "nrodoc", "docnro"]) ?? (docTipo === 80 ? buscar(arbol, ["docnro"]) : undefined)) ?? null;
  const pv = aNumero(buscar(arbol, ALIAS.ptoVta)); if (pv !== null && Number.isInteger(pv) && pv > 0) d.puntoVenta = pv;
  const nro = aNumero(buscar(arbol, ALIAS.numero)); if (nro !== null && Number.isInteger(nro) && nro > 0) d.numero = nro;
  d.fechaEmision = aFecha(buscar(arbol, ALIAS.fecha)) ?? undefined;
  const total = aNumero(buscar(arbol, ALIAS.total)); if (total !== null && total > 0) d.total = total;
  d.neto = aNumero(buscar(arbol, ALIAS.neto)); d.iva = aNumero(buscar(arbol, ALIAS.iva));
  d.otrosTributos = aNumero(buscar(arbol, ALIAS.tributos)); d.noGravado = aNumero(buscar(arbol, ALIAS.noGravado));
  d.cae = buscar(arbol, ALIAS.cae)?.replace(/\D/g, "") || null;
  d.caeVto = aFecha(buscar(arbol, ALIAS.caeVto));
  const mon = buscar(arbol, ALIAS.moneda);
  const m = (mon ?? "").toUpperCase();
  d.moneda = !m || m === "PES" || m === "ARS" ? "ARS" : m === "DOL" ? "USD" : m; // ARCA: PES = pesos, DOL = dólares

  const faltantes = REQUERIDOS.filter(([k]) => d[k] === undefined || d[k] === null).map(([, n]) => n);
  // Confianza: 100 si está completo y los importes cierran; baja por cada dato que falta o importes que no suman
  let confianza = faltantes.length === REQUERIDOS.length ? 0 : Math.max(0, 100 - 15 * faltantes.length);
  if (!faltantes.length && d.neto !== null && d.iva !== null && d.total !== undefined) {
    const suma = (d.neto ?? 0) + (d.iva ?? 0) + (d.otrosTributos ?? 0) + (d.noGravado ?? 0);
    if (Math.abs(suma - d.total) > tolerancia) confianza = 80;
  }
  return { ok: faltantes.length === 0, datos: d, faltantes, confianza };
}
