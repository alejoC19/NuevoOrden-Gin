import { describe, expect, it } from "vitest";
import { aplicarFiltros, rangoDeMes } from "../src/lib/filtros-facturas";

// Query falsa que registra las llamadas
const fake = () => { const llamadas: string[] = []; const q: any = { eq: (c: string, v: string) => (llamadas.push(`eq ${c}=${v}`), q), gte: (c: string, v: string) => (llamadas.push(`gte ${c} ${v}`), q), lte: (c: string, v: string) => (llamadas.push(`lte ${c} ${v}`), q) }; return { q, llamadas }; };

describe("rangoDeMes", () => {
  it("calcula el último día, también en febrero bisiesto", () => {
    expect(rangoDeMes("2026-12")).toEqual({ desde: "2026-12-01", hasta: "2026-12-31" });
    expect(rangoDeMes("2028-02")).toEqual({ desde: "2028-02-01", hasta: "2028-02-29" });
    expect(rangoDeMes("2027-04")?.hasta).toBe("2027-04-30");
  });
  it("rechaza formatos inválidos", () => {
    for (const m of ["", undefined, "2026-13", "2026-1", "hola"]) expect(rangoDeMes(m)).toBeNull();
  });
});

describe("aplicarFiltros", () => {
  it("aplica empresa, estado, origen, proveedor y mes", () => {
    const { q, llamadas } = fake();
    aplicarFiltros(q, { empresa: "E", estado: "en_revision", origen: "mail", proveedor: "P", mes: "2027-01" });
    expect(llamadas).toEqual(["eq empresa_id=E", "eq estado=en_revision", "eq origen=mail", "eq proveedor_id=P", "gte fecha_emision 2027-01-01", "lte fecha_emision 2027-01-31"]);
  });
  it("sin filtros no toca la consulta", () => {
    const { q, llamadas } = fake();
    aplicarFiltros(q, {});
    expect(llamadas).toEqual([]);
  });
});
