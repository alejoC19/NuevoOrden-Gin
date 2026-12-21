import { describe, expect, it } from "vitest";
import { etiquetaPeriodo, parseMonto, periodoAFecha, resumenMes } from "../src/lib/pagos-habituales";

describe("pagos habituales", () => {
  it("valida el período", () => { expect(periodoAFecha("2027-01")).toBe("2027-01-01"); expect(periodoAFecha("2027-13")).toBeNull(); expect(periodoAFecha(undefined)).toBeNull(); });
  it("etiqueta el período", () => expect(etiquetaPeriodo("2027-01")).toBe("enero 2027"));
  it("resume el mes", () => {
    const base = { moneda: "ARS", factura_id: null, requiere_factura: true, monto_pagado: null };
    const r = resumenMes([
      { ...base, estado: "pendiente", monto: 100, fecha_vencimiento: "2027-01-05" },
      { ...base, estado: "pendiente", monto: 50, fecha_vencimiento: "2027-01-25", requiere_factura: false },
      { ...base, estado: "pagado", monto: 70, monto_pagado: 80, fecha_vencimiento: "2027-01-02" },
      { ...base, estado: "omitido", monto: 9, fecha_vencimiento: "2027-01-02" },
    ], "2027-01-10");
    expect(r).toMatchObject({ pendientes: 2, pagados: 1, omitidos: 1, vencidos: 1, sinFactura: 1 });
    expect(r.totalPendiente.ARS).toBe(150); expect(r.totalPagado.ARS).toBe(80);
  });
  it("interpreta montos escritos a mano", () => {
    expect(parseMonto("1500.50")).toBe(1500.5); expect(parseMonto("1.234,56")).toBe(1234.56); expect(parseMonto("1.234")).toBe(1234); expect(parseMonto("1234,5")).toBe(1234.5); expect(parseMonto("abc")).toBeNaN();
  });
});
