import ExcelJS from "exceljs";
import { GENERICO, type FacturaExport } from "./exportadores";

export interface PagoMes { vence: string; concepto: string; proveedor: string | null; sede: string | null; monto: number; moneda: string; estado: string; factura: string }
const COLOR = "FF1F3A5F";

/** Excel mensual de una empresa: Resumen, Facturas (sin rechazadas/duplicadas) y Pagos habituales del mes. Se genera siempre desde la base. */
export async function armarReporteMensual(empresa: string, periodo: string, facturas: FacturaExport[], pagos: PagoMes[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Portal de proveedores";
  const encabezado = (ws: ExcelJS.Worksheet) => { const f = ws.getRow(1); f.font = { bold: true, color: { argb: "FFFFFFFF" } }; f.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLOR } }; ws.views = [{ state: "frozen", ySplit: 1 }]; };

  const validas = facturas.filter((f) => !["rechazada", "duplicada", "huerfana"].includes(f.estado));
  const tot: Record<string, number> = {};
  for (const f of validas) tot[f.moneda] = (tot[f.moneda] ?? 0) + (f.tipo_cbte === "NC" ? -f.total : f.total);
  const res = wb.addWorksheet("Resumen");
  res.addRows([["Empresa", empresa], ["Período", periodo], ["Comprobantes", validas.length], ...Object.entries(tot).map(([m, n]) => [`Total ${m}`, n]),
    ["Pagos habituales del mes", pagos.length], ["Pagos habituales pagados", pagos.filter((p) => p.estado === "pagado").length]]);
  res.getColumn(1).font = { bold: true }; res.columns = [{ width: 30 }, { width: 24 }];

  const wf = wb.addWorksheet("Facturas");
  wf.columns = [...GENERICO.columnas.map(([t, k]) => ({ header: t, key: k, width: k === "proveedor" ? 36 : 16 })), { header: "Estado", key: "estado", width: 14 }];
  for (const f of validas) for (const fila of GENERICO.filas(f)) wf.addRow({ ...fila, estado: f.estado });
  for (const k of ["neto", "iva", "percepciones", "otros", "total"]) wf.getColumn(k).numFmt = "#,##0.00";
  encabezado(wf);

  const wp = wb.addWorksheet("Pagos habituales");
  wp.columns = [{ header: "Vence", key: "vence", width: 12 }, { header: "Concepto", key: "concepto", width: 34 }, { header: "Proveedor", key: "proveedor", width: 30 }, { header: "Sede", key: "sede", width: 22 },
    { header: "Monto", key: "monto", width: 16 }, { header: "Moneda", key: "moneda", width: 9 }, { header: "Estado", key: "estado", width: 12 }, { header: "Factura", key: "factura", width: 12 }];
  pagos.forEach((p) => wp.addRow(p)); wp.getColumn("monto").numFmt = "#,##0.00"; encabezado(wp);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
