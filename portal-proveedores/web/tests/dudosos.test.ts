import { describe, expect, it } from "vitest";
import { camposDudosos, type FacturaRevisable } from "../src/lib/dudosos";

const base: FacturaRevisable = { confianza_ocr: 100, motivo_observacion: null, cae: "71234567890123", letra: "A", neto: 1000, iva: 210, percepciones: 0, otros_tributos: 0, total: 1210, fecha_emision: "2026-12-15", fecha_vencimiento: null };

describe("camposDudosos", () => {
  it("una factura consistente no tiene dudas", () => expect(camposDudosos(base)).toEqual([]));
  it("si los importes no suman, marca todos los importes", () =>
    expect(camposDudosos({ ...base, total: 1500 })).toEqual(expect.arrayContaining(["neto", "iva", "percepciones", "otros_tributos", "total"])));
  it("sin CAE ni letra los marca", () => expect(camposDudosos({ ...base, cae: null, letra: null })).toEqual(expect.arrayContaining(["cae", "letra"])));
  it("confianza baja marca fecha, punto de venta, número y total", () =>
    expect(camposDudosos({ ...base, confianza_ocr: 70 })).toEqual(expect.arrayContaining(["fecha_emision", "punto_venta", "numero", "total"])));
});
