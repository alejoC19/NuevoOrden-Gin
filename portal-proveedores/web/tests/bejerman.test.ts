import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import { LAYOUT, aplicarFormatoCuit, desglose, filasFactura, parsearDesglose, prepararExport, type FacturaBej } from "@/lib/bejerman";
import { escribirXls } from "@/lib/bejerman-xls";

const aysa = (o: Partial<FacturaBej> = {}): FacturaBej => ({
  id: "f1", empresa_id: "e1", proveedor_id: "p1", tipo_cbte: "A", letra: "A", punto_venta: 106, numero: 12511530, fecha_emision: "2026-11-21",
  neto: 221337.33, iva: 59761.08, percepciones: 13280.24, otros_tributos: 3961.94, total: 298340.59, concepto: "AG", exportada_bejerman: null,
  detalle_impositivo: { alicuotas: [{ tasa: 27, neto: 221337.33, iva: 59761.08 }], no_gravado: 3961.94, percepciones: [{ tipo: "IVA", importe: 6640.12 }, { tipo: "IIBB_CABA", importe: 6640.12 }] },
  empresas: { nombre: "Taurusmania S.A." }, proveedores: { razon_social: "Agua y Saneamientos Argentinos S.A.", cuit: "30709565075", dias_pago: 30 }, ...o,
});

describe("filasFactura", () => {
  it("la factura de AySA sale como en la planilla de Bejerman", () => {
    const [fila] = filasFactura(aysa(), "704");
    expect(fila).toMatchObject({
      comprobante: "FC", letra: "A", pv: "00106", numero: "12511530", condicion_pago: 100, moneda: 1, cod_proveedor: 704, documento: 30709565075,
      tipo_item: "C", codigo: "AG", producto: "Aguas estacionamiento", cant1: 1, cant2: 0, precio: 221337.33, neto_item: 221337.33, iva_item: 59761.08,
      total: 298340.59, p_iva_cod: "2408", p_iva_imp: 6640.12, p_iibb_cod: "DN38", p_iibb_imp: 6640.12, p_gcias_cod: "", p_gcias_imp: 0,
      otros_cod: "NOGR", otros_imp: 3961.94, cod_caja: "",
    });
    expect((fila.fecha as Date).toISOString().slice(0, 10)).toBe("2026-11-21");
    expect((fila.fvto as Date).toISOString().slice(0, 10)).toBe("2026-12-21");
  });
  it("dos alícuotas se cargan dos veces y las percepciones una sola", () => {
    const f = aysa({ neto: 1500, iva: 262.5, otros_tributos: 0, percepciones: 30, total: 1792.5,
      detalle_impositivo: { alicuotas: [{ tasa: 21, neto: 1000, iva: 210 }, { tasa: 10.5, neto: 500, iva: 52.5 }], percepciones: [{ tipo: "IIBB_CABA", importe: 30 }] } });
    const [a, b] = filasFactura(f, "704");
    expect([a.neto_item, a.iva_item, b.neto_item, b.iva_item]).toEqual([1000, 210, 500, 52.5]);
    expect(a.p_iibb_imp).toBe(30); expect(b.p_iibb_imp).toBe(0); expect(b.p_iibb_cod).toBe("");
    expect(a.total).toBe(1792.5); expect(b.total).toBe(1792.5); expect(a.numero).toBe(b.numero);
  });
  it("la nota de crédito va en negativo y con su letra", () => {
    const [fila] = filasFactura(aysa({ tipo_cbte: "NC", letra: "B", neto: 100, iva: 21, otros_tributos: 0, percepciones: 0, total: 121, detalle_impositivo: null }), "704");
    expect([fila.comprobante, fila.letra, fila.neto_item, fila.iva_item, fila.total]).toEqual(["NC", "B", -100, -21, -121]);
  });
  it("infiere la alícuota y la factura C no necesita letra aparte", () => {
    expect(desglose(aysa({ neto: 1000, iva: 105, otros_tributos: 0, percepciones: 0, total: 1105, detalle_impositivo: null })).alic[0][0]).toBe(10.5);
    expect(filasFactura(aysa({ tipo_cbte: "C", letra: null, neto: 500, iva: 0, otros_tributos: 0, percepciones: 0, total: 500, detalle_impositivo: null }), "704")[0].letra).toBe("C");
  });
  it("informa por qué no se puede exportar", () => {
    expect(() => filasFactura(aysa(), undefined)).toThrow(/código de Bejerman/);
    expect(() => filasFactura(aysa({ concepto: null }), "704")).toThrow(/concepto/);
    expect(() => filasFactura(aysa({ detalle_impositivo: null }), "704")).toThrow(/desglose de percepciones/);
    expect(() => filasFactura(aysa({ total: 999 }), "704")).toThrow(/desglose suma/);
  });
});

describe("prepararExport y planilla", () => {
  it("exporta las buenas, informa las malas y la planilla es un .xls legible", () => {
    const r = prepararExport([aysa(), aysa({ id: "f2", numero: 2, proveedor_id: "p2" })], new Map([["e1|p1", "704"]]));
    expect(r.exportadas).toEqual(["f1"]); expect(r.filas).toHaveLength(1);
    expect(r.errores).toHaveLength(1); expect(r.errores[0]).toContain("0106-00000002");
    const buf = escribirXls(r.filas);
    expect(buf.subarray(0, 4).toString("hex")).toBe("d0cf11e0"); // formato Excel 97-2003 (OLE2)
    const hoja = XLSX.read(buf, { type: "buffer" }).Sheets["Sheet1"];
    const filas = XLSX.utils.sheet_to_json<unknown[]>(hoja, { header: 1 });
    expect(filas[0]).toEqual((LAYOUT.columnas as [string, string][]).map(([t]) => t));
    expect(filas[1][3]).toBe("00106"); expect(filas[1][7]).toBe(704);
    // Las celdas sin dato no existen (igual que en el modelo de Bejerman): P.Gcias (col. 25) y Cod. Caja (col. 29)
    for (const c of [24, 28]) expect(hoja[XLSX.utils.encode_cell({ r: 1, c })]).toBeUndefined();
    expect(hoja[XLSX.utils.encode_cell({ r: 1, c: 20 })].v).toBe("2408"); // P.IVA con dato sí está
  });
});

describe("parsearDesglose", () => {
  it("lee el texto de la pantalla", () => {
    expect(parsearDesglose("27:221.337,33:59.761,08", "3.961,94", "IVA:6.640,12; iibb_caba:6640,12")).toEqual({
      alicuotas: [{ tasa: 27, neto: 221337.33, iva: 59761.08 }], no_gravado: 3961.94,
      percepciones: [{ tipo: "IVA", importe: 6640.12 }, { tipo: "IIBB_CABA", importe: 6640.12 }] });
  });
  it("rechaza lo mal escrito", () => {
    expect(() => parsearDesglose("", "", "")).toThrow(/al menos una alícuota/);
    expect(() => parsearDesglose("21:100", "", "")).toThrow(/tasa:neto:iva/);
    expect(() => parsearDesglose("21:100:21", "", "IVA")).toThrow(/TIPO:importe/);
    expect(() => parsearDesglose("21:abc:21", "", "")).toThrow(/número/);
  });
});

describe("código de proveedor", () => {
  it("sin ceros va como número y con ceros adelante se respeta como texto", () => {
    expect(filasFactura(aysa(), "704")[0].cod_proveedor).toBe(704);
    expect(filasFactura(aysa(), "000704")[0].cod_proveedor).toBe("000704");
  });
});

describe("aplicarFormatoCuit", () => {
  const [fila] = filasFactura(aysa(), "704");
  it("número: no cambia nada", () => expect(aplicarFormatoCuit([fila], "numero")[0].documento).toBe(30709565075));
  it("texto sin guiones y texto con guiones", () => {
    expect(aplicarFormatoCuit([fila], "texto")[0].documento).toBe("30709565075");
    expect(aplicarFormatoCuit([fila], "guiones")[0].documento).toBe("30-70956507-5");
  });
});
