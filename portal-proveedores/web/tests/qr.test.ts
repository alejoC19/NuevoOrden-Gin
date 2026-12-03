import { describe, it, expect } from "vitest";
import { parseQrAfip } from "@/lib/qr";

const crear = (o: object) =>
  "https://www.afip.gob.ar/fe/qr/?p=" + Buffer.from(JSON.stringify(o)).toString("base64");
const base = { ver: 1, fecha: "2026-12-10", cuit: 30111111118, ptoVta: 3, tipoCmp: 1, nroCmp: 1234,
  importe: 1210, moneda: "PES", ctz: 1, tipoDocRec: 80, nroDocRec: 30708039442, tipoCodAut: "E", codAut: 71234567890123 };

describe("parseQrAfip", () => {
  it("lee una factura A", () => {
    const r = parseQrAfip(crear(base))!;
    expect(r).toMatchObject({ cuitEmisor: "30111111118", cuitReceptor: "30708039442", tipoCbte: "A", puntoVenta: 3, numero: 1234, total: 1210, moneda: "ARS", fechaEmision: "2026-12-10" });
  });
  it("mapea B, C y notas de crédito", () => {
    expect(parseQrAfip(crear({ ...base, tipoCmp: 6 }))!.tipoCbte).toBe("B");
    expect(parseQrAfip(crear({ ...base, tipoCmp: 11 }))!.tipoCbte).toBe("C");
    expect(parseQrAfip(crear({ ...base, tipoCmp: 3 }))!.tipoCbte).toBe("NC");
  });
  it("mapea las liquidaciones de servicios públicos (17 y 18) como LSP con su letra", () => {
    expect(parseQrAfip(crear({ ...base, tipoCmp: 17 }))).toMatchObject({ tipoCbte: "LSP", letra: "A" });
    expect(parseQrAfip(crear({ ...base, tipoCmp: 18 }))).toMatchObject({ tipoCbte: "LSP", letra: "B" });
  });
  it("rechaza URLs de otro dominio, base64 roto y comprobantes desconocidos", () => {
    expect(parseQrAfip("https://evil.com/?p=" + Buffer.from("{}").toString("base64"))).toBeNull();
    expect(parseQrAfip("https://www.afip.gob.ar/fe/qr/?p=%%%")).toBeNull();
    expect(parseQrAfip("hola")).toBeNull();
    expect(parseQrAfip(crear({ ...base, tipoCmp: 999 }))).toBeNull();
  });
  it("informa la letra, también en notas de crédito", () => {
    expect(parseQrAfip(crear({ ...base, tipoCmp: 3 }))).toMatchObject({ tipoCbte: "NC", letra: "A" });
    expect(parseQrAfip(crear({ ...base, tipoCmp: 8 }))).toMatchObject({ tipoCbte: "NC", letra: "B" });
    expect(parseQrAfip(crear(base))!.letra).toBe("A");
  });
  it("sin CUIT receptor si el documento no es CUIT", () => {
    expect(parseQrAfip(crear({ ...base, tipoDocRec: 96 }))!.cuitReceptor).toBeNull();
  });
});
