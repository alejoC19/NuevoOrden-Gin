import { describe, it, expect } from "vitest";
import { extraerDatosDeTexto } from "@/lib/texto";

describe("extraerDatosDeTexto", () => {
  it("extrae los datos de una factura típica", () => {
    const t = `FACTURA A  CUIT: 30-11111111-8  Punto de Venta: 0003  Comp. Nro: 00001234
      Fecha de Emisión: 10/12/2026  CUIT: 30708039442  Importe Total: $ 1.210,50  CAE N°: 71234567890123`;
    expect(extraerDatosDeTexto(t)).toEqual({ cuits: ["30111111118", "30708039442"], puntoVenta: 3, numero: 1234, fechaEmision: "2026-12-10", cae: "71234567890123", total: 1210.5 });
  });
  it("devuelve vacío si no reconoce nada", () => expect(extraerDatosDeTexto("hola")).toEqual({ cuits: [] }));
});
