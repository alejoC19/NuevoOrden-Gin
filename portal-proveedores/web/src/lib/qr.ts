// Lectura del QR de comprobantes AFIP/ARCA.
// El QR contiene una URL: https://www.afip.gob.ar/fe/qr/?p=<JSON en base64>
export type TipoCbte = "A" | "B" | "C" | "M" | "NC" | "ND";

export interface DatosQr {
  cuitEmisor: string;
  cuitReceptor: string | null;
  tipoCbte: TipoCbte;
  codigoTipoCmp: number;
  puntoVenta: number;
  numero: number;
  fechaEmision: string; // AAAA-MM-DD
  total: number;
  moneda: string;
  cae: string;
}

// Códigos de tipo de comprobante de ARCA → tipo del portal.
// Las NC/ND pierden la letra (el modelo solo distingue A/B/C/M/NC/ND).
const TIPOS: Record<number, TipoCbte> = {
  1: "A", 2: "ND", 3: "NC", 6: "B", 7: "ND", 8: "NC",
  11: "C", 12: "ND", 13: "NC", 51: "M", 52: "ND", 53: "NC",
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
