// Pagos habituales: períodos (YYYY-MM), etiquetas y resumen del mes.
export const PERIODICIDADES = ["mensual", "bimestral", "trimestral", "semestral", "anual"] as const;
export const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** "2027-01" → "2027-01-01"; devuelve null si no es válido. */
export function periodoAFecha(p: string | null | undefined): string | null {
  return p && /^\d{4}-(0[1-9]|1[0-2])$/.test(p) ? `${p}-01` : null;
}
export const etiquetaPeriodo = (p: string) => `${MESES[Number(p.slice(5, 7)) - 1]} ${p.slice(0, 4)}`;
export const mesActual = (hoy: string) => hoy.slice(0, 7);

export type Programado = { estado: string; monto: number; monto_pagado: number | null; moneda: string; fecha_vencimiento: string; factura_id: string | null; requiere_factura: boolean };
export function resumenMes(items: Programado[], hoy: string) {
  const r = { pendientes: 0, pagados: 0, omitidos: 0, vencidos: 0, sinFactura: 0, totalPendiente: {} as Record<string, number>, totalPagado: {} as Record<string, number> };
  for (const x of items) {
    if (x.estado === "omitido") { r.omitidos++; continue; }
    if (x.estado === "pagado") { r.pagados++; r.totalPagado[x.moneda] = (r.totalPagado[x.moneda] ?? 0) + (x.monto_pagado ?? x.monto); continue; }
    r.pendientes++;
    if (x.fecha_vencimiento < hoy) r.vencidos++;
    if (x.requiere_factura && !x.factura_id) r.sinFactura++;
    r.totalPendiente[x.moneda] = (r.totalPendiente[x.moneda] ?? 0) + x.monto;
  }
  return r;
}

/** Monto escrito a mano: acepta "1.234,56", "1234,56" y "1500.50"; "1.234" (grupos de 3) es 1234. Devuelve NaN si no se entiende. */
export function parseMonto(texto: string): number {
  const t = texto.trim().replace(/\s/g, "");
  if (!/^\d[\d.,]*$/.test(t)) return NaN;
  if (t.includes(",")) return Number(t.replace(/\./g, "").replace(",", "."));
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) return Number(t.replace(/\./g, ""));
  return Number(t);
}
