import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { leerFactura } from "../src/lib/lectura";
import { textoDePdf } from "../src/lib/lector-pdf-servidor";

const xml = readFileSync(new URL("./fixtures/comprobante-wsfe.xml", import.meta.url), "utf8");

async function pdfConTexto(lineas: string[]) {
  const pdf = await PDFDocument.create(); const page = pdf.addPage([595, 842]); const font = await pdf.embedFont(StandardFonts.Helvetica);
  lineas.forEach((l, i) => page.drawText(l, { x: 40, y: 780 - i * 18, size: 11, font }));
  return new Uint8Array(await pdf.save());
}

describe("textoDePdf (pdf-parse en el servidor)", () => {
  it("extrae el texto de un PDF", async () => {
    const t = await textoDePdf(await pdfConTexto(["Hola factura", "Importe Total: $ 1.210,00"]));
    expect(t).toContain("Hola factura");
    expect(t).toContain("1.210,00");
  });
});

describe("leerFactura", () => {
  it("el XML completo gana: fuente xml y confianza 100", async () => {
    const r = await leerFactura({ xml, pdf: await pdfConTexto(["otra cosa"]), ocr: null });
    expect(r).toMatchObject({ fuente: "xml", confianza: 100, faltantes: [] });
    expect(r.datos.numero).toBe(1234);
  });
  it("sin XML lee el texto del PDF y la confianza queda debajo de 90 (siempre se revisa)", async () => {
    const pdf = await pdfConTexto(["CUIT: 30-11111111-8", "Punto de Venta: 0003 Comp. Nro: 00001234", "Fecha de Emision: 15/12/2026",
      "CUIT: 30-70803944-2", "Importe Total: $ 1.210,00", "CAE N: 71234567890123"]);
    const r = await leerFactura({ pdf, cuitEmpresa: "30708039442", ocr: null });
    expect(r.fuente).toBe("pdf_texto");
    expect(r.datos).toMatchObject({ cuitEmisor: "30111111118", puntoVenta: 3, numero: 1234, total: 1210, fechaEmision: "2026-12-15" });
    expect(r.confianza).toBeLessThan(90);
  });
  it("un XML incompleto cae al PDF y avisa", async () => {
    const r = await leerFactura({ xml: "<Comprobante><Numero>5</Numero></Comprobante>", pdf: await pdfConTexto(["nada util para leer en este texto de prueba"]), ocr: null });
    expect(r.aviso).toBeTruthy();
    expect(r.faltantes.length).toBeGreaterThan(0);
  });
  it("un PDF sin texto y sin OCR queda para revisión manual", async () => {
    const pdf = new Uint8Array(await (await PDFDocument.create().then(async (d) => { d.addPage(); return d; })).save());
    const r = await leerFactura({ pdf, ocr: null });
    expect(r.fuente).toBe("ninguna");
    expect(r.confianza).toBe(0);
  });
  it("con OCR configurado lo usa para completar", async () => {
    const pdf = new Uint8Array(await (await PDFDocument.create().then(async (d) => { d.addPage(); return d; })).save());
    const ocr = { nombre: "falso", leer: async () => ({ confianza: 88, datos: { cuitEmisor: "30111111118", puntoVenta: 1, numero: 2, fechaEmision: "2026-12-01", total: 100 } }) };
    const r = await leerFactura({ pdf, ocr });
    expect(r).toMatchObject({ fuente: "ocr", confianza: 88, faltantes: [] });
  });
});
