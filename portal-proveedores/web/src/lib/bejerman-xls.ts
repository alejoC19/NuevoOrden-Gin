import * as XLSX from "xlsx";
import { LAYOUT, type Fila, type Layout } from "./bejerman";

/** Planilla .xls (formato Excel 97-2003, el que lee Bejerman) con la cabecera exacta del modelo. */
export function escribirXls(filas: Fila[], layout: Layout = LAYOUT): Buffer {
  const columnas = layout.columnas as [string, string][];
  // Las celdas sin dato NO se escriben (como en el modelo): un texto vacío no es lo mismo que una celda vacía para el conversor de Bejerman.
  const aoa: (string | number | Date | null)[][] = [columnas.map(([t]) => t)];
  for (const f of filas) aoa.push(columnas.map(([, campo]) => (f[campo] === "" ? null : f[campo])));
  const ws = XLSX.utils.aoa_to_sheet(aoa, { cellDates: true });
  columnas.forEach(([, campo], c) => {
    if (campo !== "fecha" && campo !== "fvto") return;
    for (let r = 1; r < aoa.length; r++) { const cel = ws[XLSX.utils.encode_cell({ r, c })]; if (cel) cel.z = "dd/mm/yyyy"; }
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  return XLSX.write(wb, { bookType: "biff8", type: "buffer", cellDates: true }) as Buffer;
}
