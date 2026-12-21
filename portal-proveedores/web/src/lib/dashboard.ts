// Resumen de cuentas por pagar de una empresa. Puro (sin base) para poder probarlo.
export interface FacturaDash { id: string; estado: string; tipo_cbte: string; total: number; moneda: string; fecha_vencimiento: string | null }
export type Monto = Record<string, number>; // moneda → importe
export interface Celda { n: number; total: Monto }
export interface Resumen { vencidas: Celda; vence7: Celda; vence15: Celda; vence30: Celda; sinVencimiento: Celda; pendientesOp: Celda; porAprobar: Celda; enRevision: Celda }

const A_PAGAR = ["aprobada", "programada"];
const POR_APROBAR = ["subida", "validada", "observada"];
const vacia = (): Celda => ({ n: 0, total: {} });
const sumar = (c: Celda, f: FacturaDash) => { c.n++; c.total[f.moneda] = Math.round(((c.total[f.moneda] ?? 0) + (f.tipo_cbte === "NC" ? -f.total : f.total)) * 100) / 100; };

export function sumarDias(iso: string, dias: number): string {
  const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + dias); return d.toISOString().slice(0, 10);
}

/** `enOp`: ids de facturas que ya están en una OP activa. Vence en 7: hasta hoy+7; en 15: de +8 a +15; en 30: de +16 a +30. */
export function resumenCuentasPorPagar(facturas: FacturaDash[], enOp: Set<string>, hoy: string): Resumen {
  const r: Resumen = { vencidas: vacia(), vence7: vacia(), vence15: vacia(), vence30: vacia(), sinVencimiento: vacia(), pendientesOp: vacia(), porAprobar: vacia(), enRevision: vacia() };
  const l7 = sumarDias(hoy, 7), l15 = sumarDias(hoy, 15), l30 = sumarDias(hoy, 30);
  for (const f of facturas) {
    if (f.estado === "en_revision") sumar(r.enRevision, f);
    else if (POR_APROBAR.includes(f.estado)) sumar(r.porAprobar, f);
    if (!A_PAGAR.includes(f.estado)) continue;
    if (f.estado === "aprobada" && !enOp.has(f.id)) sumar(r.pendientesOp, f);
    const v = f.fecha_vencimiento;
    if (!v) sumar(r.sinVencimiento, f);
    else if (v < hoy) sumar(r.vencidas, f);
    else if (v <= l7) sumar(r.vence7, f);
    else if (v <= l15) sumar(r.vence15, f);
    else if (v <= l30) sumar(r.vence30, f);
  }
  return r;
}
