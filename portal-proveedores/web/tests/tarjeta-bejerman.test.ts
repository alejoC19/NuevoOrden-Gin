import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Tarjeta, type Item } from "@/app/(portal)/admin/bejerman/ExportarBejerman";

const aysa: Item = {
  id: "f1", proveedor_id: "p1", proveedor: "Agua y Saneamientos Argentinos S.A.", comprobante: "A 0106-12511530",
  neto: 221337.33, iva: 59761.08, percepciones: 13280.24, otros: 3961.94, total: 298340.59,
  concepto: "ag", detalle: null, percProveedor: null, codigo: "704", error: "falta el desglose de percepciones (IVA / IIBB CABA / Ganancias)", yaExportada: false,
};
const html = (it: Item) => renderToStaticMarkup(createElement(Tarjeta, { it, empresaId: "e1", alCambiar: () => {} }));

describe("pantalla de desglose para Bejerman", () => {
  it("precarga la alícuota 27%, el neto, el IVA y el no gravado de la factura de AySA", () => {
    const h = html(aysa);
    expect(h).toContain('<option value="27" selected="">27%</option>');
    expect(h).toContain('value="221337,33"');
    expect(h).toContain('value="59761,08"');
    expect(h).toContain('value="3961,94"');
    expect(h).toContain('<option value="AG" selected="">AG – Aguas estacionamiento</option>'); // «ag» se normaliza a AG
  });
  it("avisa que falta repartir las percepciones y que la suma todavía no cierra", () => {
    const h = html(aysa);
    expect(h).toContain("repartilas entre IVA, IIBB CABA y Ganancias");
    expect(h).toContain("La suma es");
  });
  it("precarga las percepciones que el portal leyó del PDF", () => {
    const h = html({ ...aysa, percProveedor: [{ tipo: "IVA", importe: 6640.12 }, { tipo: "IIBB_CABA", importe: 6640.12 }] });
    expect(h.match(/value="6640,12"/g)).toHaveLength(2);
    expect(h).toContain("La suma coincide con el total");
    expect(h).not.toContain("repartilas");
  });
  it("con el desglose guardado muestra que la suma coincide con el total", () => {
    const h = html({ ...aysa, error: null, detalle: { alicuotas: [{ tasa: 27, neto: 221337.33, iva: 59761.08 }], no_gravado: 3961.94, percepciones: [{ tipo: "IVA", importe: 6640.12 }, { tipo: "IIBB_CABA", importe: 6640.12 }] } });
    expect(h).toContain("La suma coincide con el total");
    expect(h).toContain("Lista para exportar");
  });
});
