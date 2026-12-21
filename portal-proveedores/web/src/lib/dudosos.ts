// Campos dudosos de una factura en revisión: lo que la pantalla de revisión resalta para que Compras lo confirme.
export interface FacturaRevisable {
  confianza_ocr: number | null; motivo_observacion: string | null; cae: string | null; letra: string | null;
  neto: number; iva: number; percepciones: number; otros_tributos: number; total: number; fecha_emision: string; fecha_vencimiento: string | null;
}
export type CampoDudoso = "neto" | "iva" | "percepciones" | "otros_tributos" | "total" | "cae" | "letra" | "fecha_emision" | "punto_venta" | "numero";

export function camposDudosos(f: FacturaRevisable, tolerancia = 1): CampoDudoso[] {
  const out = new Set<CampoDudoso>();
  const suma = Number(f.neto) + Number(f.iva) + Number(f.percepciones) + Number(f.otros_tributos);
  if (Math.abs(suma - Number(f.total)) > tolerancia) ["neto", "iva", "percepciones", "otros_tributos", "total"].forEach((c) => out.add(c as CampoDudoso));
  if (!f.cae) out.add("cae");
  if (!f.letra) out.add("letra");
  // Lectura poco confiable: todo lo que se lee de un documento se confirma
  if (f.confianza_ocr !== null && f.confianza_ocr < 90) (["fecha_emision", "punto_venta", "numero", "total"] as CampoDudoso[]).forEach((c) => out.add(c));
  return [...out];
}
