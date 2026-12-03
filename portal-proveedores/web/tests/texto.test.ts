import { describe, it, expect } from "vitest";
import { extraerDatosDeTexto } from "@/lib/texto";

describe("extraerDatosDeTexto", () => {
  it("extrae los datos de una factura típica", () => {
    const t = `FACTURA A  CUIT: 30-11111111-8  Punto de Venta: 0003  Comp. Nro: 00001234
      Fecha de Emisión: 10/12/2026  CUIT: 30708039442  Importe Total: $ 1.210,50  CAE N°: 71234567890123`;
    expect(extraerDatosDeTexto(t)).toEqual({ cuits: ["30111111118", "30708039442"], puntoVenta: 3, numero: 1234, fechaEmision: "2026-12-10", cae: "71234567890123", total: 1210.5 });
  });
  it("lee una liquidación de servicios públicos (AySA)", () => {
    const t = `CUIT N° 30-70956507-5 LSP - LIQUIDACIÓN DE SERVICIOS PÚBLICOS A17 N° 0106A12511530 Fecha de emisión: 21/11/2026 | Frecuencia: MENSUAL
      C.E.S.P: 37455006589266| Fecha Vto: 21/11/2026  Tasas e Impuestos Alícuota Monto Base Financiamiento ERAS 1.040% 221.337,33 2.301,91 Financiamiento APLA 0.750% 221.337,33 1.660,03
      IVA Base 27.000% 221.337,33 59.761,08 Perc. IVA 3.000% 221.337,33 6.640,12 Perc. IIBB CABA 3.000% 221.337,33 6.640,12 Total Tasas e Impuestos $ 77.003,26
      Total a debitar el 21/12/2026 $ 298.340,59`;
    expect(extraerDatosDeTexto(t)).toEqual({ cuits: ["30709565075"], tipo: "A", puntoVenta: 106, numero: 12511530, fechaEmision: "2026-11-21", cae: "37455006589266", total: 298340.59, neto: 221337.33, iva: 59761.08, percepciones: 13280.24, otrosTributos: 3961.94,
      percepcionesDetalle: [{ tipo: "IVA", importe: 6640.12 }, { tipo: "IIBB_CABA", importe: 6640.12 }] });
  });
  it("devuelve vacío si no reconoce nada", () => expect(extraerDatosDeTexto("hola")).toEqual({ cuits: [] }));
});
