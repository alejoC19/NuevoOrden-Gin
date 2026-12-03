// Lectura del QR de comprobantes AFIP/ARCA.
// El QR contiene una URL: https://www.afip.gob.ar/fe/qr/?p=<JSON en base64>
export type TipoCbte = "A" | "B" | "C" | "M" | "NC" | "ND" | "LSP";

export type Letra = "A" | "B" | "C" | "M";

export interface DatosQr {
  cuitEmisor: string;
  cuitReceptor: string | null;
  tipoCbte: TipoCbte;
  letra: Letra;
  codigoTipoCmp: number;
  puntoVenta: number;
  numero: number;
  fechaEmision: string; // AAAA-MM-DD
  total: number;
  moneda: string;
  cae: string;
}

// Códigos de tipo de comprobante de ARCA → tipo del portal.
// Las NC/ND y las liquidaciones de servicios públicos (LSP, códigos 17 y 18) pierden la letra:
// se guarda aparte en `letra` (el modelo distingue A/B/C/M/NC/ND/LSP).
const TIPOS: Record<number, TipoCbte> = {
  1: "A", 2: "ND", 3: "NC", 6: "B", 7: "ND", 8: "NC",
  11: "C", 12: "ND", 13: "NC", 51: "M", 52: "ND", 53: "NC", 17: "LSP", 18: "LSP",
};

// Letra de cada código de comprobante (las NC/ND la necesitan para Bejerman)
const LETRAS: Record<number, Letra> = {
  1: "A", 2: "A", 3: "A", 6: "B", 7: "B", 8: "B", 11: "C", 12: "C", 13: "C", 51: "M", 52: "M", 53: "M", 17: "A", 18: "B",
};

export function parseQrAfip(contenido: string): DatosQr | null {
  try {
    const url = new URL(contenido.trim());
    if (!url.hostname.endsWith("afip.gob.ar") && !url.hostname.endsWith("arca.gob.ar")) return null;
    const p = url.searchParams.get("p");
    if (!p) return null;
    const b64 = p.replace(/-/g, "+").replace(/_/g, "/");
    const json = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))));
    const tipo = TIPOS[Number(json.tipoCmp)];
    if (!tipo || !json.cuit || !json.ptoVta || !json.nroCmp || !json.fecha) return null;
    const cuitRec = json.nroDocRec && Number(json.tipoDocRec) === 80 ? String(json.nroDocRec).padStart(11, "0") : null;
    return {
      cuitEmisor: String(json.cuit).padStart(11, "0"),
      cuitReceptor: cuitRec,
      tipoCbte: tipo,
      letra: LETRAS[Number(json.tipoCmp)],
      codigoTipoCmp: Number(json.tipoCmp),
      puntoVenta: Number(json.ptoVta),
      numero: Number(json.nroCmp),
      fechaEmision: String(json.fecha).slice(0, 10),
      total: Number(json.importe),
      moneda: json.moneda === "PES" || !json.moneda ? "ARS" : String(json.moneda),
      cae: String(json.codAut ?? ""),
    };
  } catch {
    return null;
  }
}
