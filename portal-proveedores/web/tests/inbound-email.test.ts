import { describe, expect, it } from "vitest";
import { normalizarCorreo } from "../src/lib/inbound-email";
import { GENERICO, type FacturaExport } from "../src/lib/exportadores";

describe("correo entrante", () => {
  it("normaliza el JSON de Postmark", () => {
    const c = normalizarCorreo({ From: "Prov <prov@x.com>", ToFull: [{ Email: "Facturas@Empresa.com" }], To: "facturas@empresa.com", Subject: "Factura", Attachments: [{ Name: "a.pdf", Content: Buffer.from("%PDF-1").toString("base64"), ContentType: "application/pdf" }, { Name: "vacio", Content: "" }] })!;
    expect(c.destinatarios).toEqual(["facturas@empresa.com"]);
    expect(c.adjuntos).toHaveLength(1);
    expect(c.adjuntos[0].bytes.toString()).toBe("%PDF-1");
  });
  it("rechaza lo que no es un correo", () => { expect(normalizarCorreo(null)).toBeNull(); expect(normalizarCorreo({})).toBeNull(); });
});

describe("exportador genérico", () => {
  const f: FacturaExport = { id: "1", tipo_cbte: "NC", letra: "A", punto_venta: 3, numero: 45, fecha_emision: "2027-01-05", fecha_vencimiento: null, neto: 100, iva: 21, percepciones: 0, otros_tributos: 0, total: 121, moneda: "ARS", estado: "aprobada", proveedores: { razon_social: "X SA", cuit: "30111111118" } };
  it("las notas de crédito van en negativo", () => { const [fila] = GENERICO.filas(f); expect(fila.total).toBe(-121); expect(fila.comprobante).toBe("0003-00000045"); });
  it("nombra el archivo", () => expect(GENERICO.archivo("Tajanat S.A.", "2027-01")).toBe("COMPRAS_Tajanat_S_A__2027-01.xlsx"));
});
