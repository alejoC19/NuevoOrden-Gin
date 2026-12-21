// Exportación contable enchufable por empresa (empresas.sistema_contable). Bejerman conserva su flujo propio (COMPRAS_MEDPAGO.XLS);
// 'generico' es una planilla neutra que sirve de base cuando se defina el sistema de las otras empresas: se agrega un exportador y listo.
export interface FacturaExport {
  id: string; tipo_cbte: string; letra: string | null; punto_venta: number; numero: number; fecha_emision: string; fecha_vencimiento: string | null;
  neto: number; iva: number; percepciones: number; otros_tributos: number; total: number; moneda: string; estado: string;
  proveedores: { razon_social: string; cuit: string };
}
export type FilaExport = Record<string, string | number>;
export interface Exportador { id: string; nombre: string; archivo: (empresa: string, periodo: string) => string; columnas: [titulo: string, campo: string][]; filas: (f: FacturaExport) => FilaExport[] }

const signo = (f: FacturaExport) => (f.tipo_cbte === "NC" ? -1 : 1);
const r2 = (n: number) => Math.round(n * 100) / 100;

export const GENERICO: Exportador = {
  id: "generico", nombre: "Planilla genérica",
  archivo: (empresa, periodo) => `COMPRAS_${empresa.replace(/[^A-Za-z0-9]+/g, "_")}_${periodo}.xlsx`,
  columnas: [["Fecha", "fecha"], ["Tipo", "tipo"], ["Letra", "letra"], ["Comprobante", "comprobante"], ["CUIT proveedor", "cuit"], ["Proveedor", "proveedor"], ["Neto", "neto"], ["IVA", "iva"],
    ["Percepciones", "percepciones"], ["Otros tributos", "otros"], ["Total", "total"], ["Moneda", "moneda"], ["Vencimiento", "vencimiento"]],
  filas: (f) => { const s = signo(f); return [{
    fecha: f.fecha_emision, tipo: f.tipo_cbte, letra: f.letra ?? "", comprobante: `${String(f.punto_venta).padStart(4, "0")}-${String(f.numero).padStart(8, "0")}`, cuit: f.proveedores.cuit, proveedor: f.proveedores.razon_social,
    neto: r2(s * f.neto), iva: r2(s * f.iva), percepciones: r2(s * f.percepciones), otros: r2(s * f.otros_tributos), total: r2(s * f.total), moneda: f.moneda, vencimiento: f.fecha_vencimiento ?? "" }]; },
};
export const EXPORTADORES: Record<string, Exportador | undefined> = { generico: GENERICO };
