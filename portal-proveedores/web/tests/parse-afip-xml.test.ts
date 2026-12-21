import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { aFecha, aNumero, parseAfipXml } from "../src/lib/parse-afip-xml";

const fx = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");

describe("parseAfipXml", () => {
  it("lee un XML con los nombres del WSFE (con namespace)", () => {
    const r = parseAfipXml(fx("comprobante-wsfe.xml"));
    expect(r.ok).toBe(true);
    expect(r.confianza).toBe(100);
    expect(r.datos).toMatchObject({ cuitEmisor: "30111111118", cuitReceptor: "30708039442", tipoCbte: "A", letra: "A", puntoVenta: 3, numero: 1234,
      fechaEmision: "2026-12-15", neto: 1000, iva: 210, total: 1210, moneda: "ARS", cae: "71234567890123", caeVto: "2026-12-25" });
  });
  it("distingue el CUIT del emisor del del receptor y entiende decimales con coma", () => {
    const r = parseAfipXml(fx("comprobante-generico.xml"));
    expect(r.ok).toBe(true);
    expect(r.datos).toMatchObject({ cuitEmisor: "30222222229", cuitReceptor: "30687104133", tipoCbte: "B", puntoVenta: 12, numero: 45, total: 1310, neto: 1000, iva: 210 });
  });
  it("si faltan datos lo dice y baja la confianza", () => {
    const r = parseAfipXml("<Comprobante><PuntoVenta>1</PuntoVenta><Numero>5</Numero></Comprobante>");
    expect(r.ok).toBe(false);
    expect(r.faltantes).toEqual(expect.arrayContaining(["CUIT del emisor", "total", "fecha de emisión"]));
    expect(r.confianza).toBeLessThan(90);
  });
  it("si los importes no cierran, la confianza queda debajo de 90", () => {
    const r = parseAfipXml(fx("comprobante-wsfe.xml").replace("<ns2:ImpIVA>210.00", "<ns2:ImpIVA>10.00"));
    expect(r.ok).toBe(true);
    expect(r.confianza).toBe(80);
  });
  it("un XML vacío o roto no explota", () => {
    expect(parseAfipXml("").ok).toBe(false);
    expect(parseAfipXml("<a><b></a>").confianza).toBe(0);
    expect(parseAfipXml("no soy xml").ok).toBe(false);
  });
  it("tipos de comprobante desconocidos quedan como faltante", () => {
    const r = parseAfipXml(fx("comprobante-wsfe.xml").replace("<ns2:CbteTipo>1<", "<ns2:CbteTipo>999<"));
    expect(r.ok).toBe(false);
    expect(r.faltantes).toContain("tipo de comprobante");
  });
});

describe("aNumero / aFecha", () => {
  it("interpreta formatos", () => {
    expect(aNumero("1.210,50")).toBe(1210.5); expect(aNumero("1210.50")).toBe(1210.5); expect(aNumero("12,5")).toBe(12.5); expect(aNumero("x")).toBeNull();
    expect(aFecha("20261215")).toBe("2026-12-15"); expect(aFecha("2026-12-15T10:00:00")).toBe("2026-12-15"); expect(aFecha("15/12/2026")).toBe("2026-12-15");
    expect(aFecha("20261345")).toBeNull(); expect(aFecha("20260230")).toBeNull();
  });
});
