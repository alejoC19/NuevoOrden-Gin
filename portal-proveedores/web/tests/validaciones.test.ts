import { describe, it, expect } from "vitest";
import { validarFactura, type DatosFactura, type ContextoValidacion } from "@/lib/validaciones";

const ctx: ContextoValidacion = { cuitProveedor: "30111111118", cuitEmpresa: "30708039442", hoy: "2026-12-15", tolerancia: 1 };
const ok: DatosFactura = { tipoCbte: "A", puntoVenta: 3, numero: 10, fechaEmision: "2026-12-10", neto: 1000, iva: 210, percepciones: 0, otrosTributos: 0, total: 1210, cuitEmisor: "30111111118", cuitReceptor: "30708039442" };

describe("validarFactura", () => {
  it("acepta una factura correcta", () => expect(validarFactura(ok, ctx)).toEqual([]));
  it("rechaza CUIT emisor ajeno", () => expect(validarFactura({ ...ok, cuitEmisor: "30222222229" }, ctx)[0]).toMatch(/emisor/));
  it("rechaza CUIT receptor distinto a la empresa", () => expect(validarFactura({ ...ok, cuitReceptor: "30687104133" }, ctx)[0]).toMatch(/receptor/));
  it("acepta CUIT con guiones", () => expect(validarFactura({ ...ok, cuitEmisor: "30-11111111-8" }, ctx)).toEqual([]));
  it("sin CUIT leído (carga manual) no bloquea", () => expect(validarFactura({ ...ok, cuitEmisor: null, cuitReceptor: null }, ctx)).toEqual([]));
  it("empresa sin CUIT cargado: no valida receptor", () => expect(validarFactura(ok, { ...ctx, cuitEmpresa: null })).toEqual([]));
  it("total > 0", () => expect(validarFactura({ ...ok, neto: 0, iva: 0, total: 0 }, ctx).join()).toMatch(/mayor a cero/));
  it("tolerancia de redondeo", () => {
    expect(validarFactura({ ...ok, total: 1210.8 }, ctx)).toEqual([]);
    expect(validarFactura({ ...ok, total: 1215 }, ctx).join()).toMatch(/no coincide con neto/);
    expect(validarFactura({ ...ok, total: 1215 }, { ...ctx, tolerancia: 10 })).toEqual([]);
  });
  it("incluye percepciones y otros tributos", () =>
    expect(validarFactura({ ...ok, percepciones: 30, otrosTributos: 10, total: 1250 }, ctx)).toEqual([]));
  it("fecha futura y fecha inválida", () => {
    expect(validarFactura({ ...ok, fechaEmision: "2026-12-16" }, ctx).join()).toMatch(/futura/);
    expect(validarFactura({ ...ok, fechaEmision: "2026-13-45" }, ctx).join()).toMatch(/no es válida/);
  });
  it("punto de venta y número inválidos", () => {
    expect(validarFactura({ ...ok, puntoVenta: 0 }, ctx).join()).toMatch(/punto de venta/);
    expect(validarFactura({ ...ok, numero: -1 }, ctx).join()).toMatch(/número/);
  });
});
