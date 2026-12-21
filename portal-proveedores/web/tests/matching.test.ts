import { describe, expect, it } from "vitest";
import { puntuar, similitudNombre, sugerir, type FacturaMatch, type PagoMatch } from "../src/lib/matching";

const pago: PagoMatch = { empresa_id: "e1", moneda: "ARS", monto: 100000, fecha_vencimiento: "2027-01-10", proveedor_id: null, proveedor_nombre: "Telecom Arg Sa" };
const fac = (o: Partial<FacturaMatch> = {}): FacturaMatch => ({ id: "f1", empresa_id: "e1", proveedor_id: "p1", proveedor: "TELECOM ARGENTINA S.A.", tipo_cbte: "FC", total: 100000, moneda: "ARS", fecha_emision: "2026-12-20", fecha_vencimiento: "2027-01-12", estado: "aprobada", ...o });

describe("matching", () => {
  it("compara nombres ignorando sociedad y acentos", () => { expect(similitudNombre("Telecom Arg Sa", "TELECOM ARGENTINA S.A.")).toBe(1); expect(similitudNombre("Allianz", "Zurich")).toBe(0); });
  it("puntúa alto proveedor+monto+fecha", () => expect(puntuar(pago, fac())!.score).toBeGreaterThanOrEqual(80));
  it("usa proveedor_id cuando está", () => expect(puntuar({ ...pago, proveedor_id: "p1", proveedor_nombre: "x" }, fac())!.motivos).toContain("mismo proveedor"));
  it("descarta otra empresa, otra moneda, NC y rechazadas", () => {
    for (const o of [{ empresa_id: "e2" }, { moneda: "USD" }, { tipo_cbte: "NC" }, { estado: "rechazada" }]) expect(puntuar(pago, fac(o))).toBeNull();
  });
  it("ordena y filtra por umbral", () => {
    const r = sugerir(pago, [fac({ id: "a", total: 130000 }), fac({ id: "b" }), fac({ id: "c", proveedor: "Otro", total: 5 })]);
    expect(r.map((x) => x.id)).toEqual(["b", "a"]);
  });
});
