import { describe, expect, it } from "vitest";
import { resumenCuentasPorPagar, sumarDias, type FacturaDash } from "../src/lib/dashboard";
import { traducirErrorRpc } from "../src/lib/op";

const f = (id: string, estado: string, venc: string | null, total = 100, extra: Partial<FacturaDash> = {}): FacturaDash => ({ id, estado, tipo_cbte: "A", total, moneda: "ARS", fecha_vencimiento: venc, ...extra });
const HOY = "2027-01-15";

describe("resumenCuentasPorPagar", () => {
  it("reparte por vencimiento: vencidas, 7, 15 y 30 días", () => {
    const r = resumenCuentasPorPagar([f("1", "aprobada", "2027-01-14"), f("2", "aprobada", "2027-01-15"), f("3", "aprobada", "2027-01-22"), f("4", "programada", "2027-01-23"),
      f("5", "aprobada", "2027-01-30"), f("6", "aprobada", "2027-01-31"), f("7", "aprobada", "2027-02-14"), f("8", "aprobada", "2027-02-15")], new Set(), HOY);
    expect([r.vencidas.n, r.vence7.n, r.vence15.n, r.vence30.n]).toEqual([1, 2, 2, 2]); // 02-15 queda fuera (hoy+31)
  });
  it("las notas de crédito restan y las monedas no se mezclan", () => {
    const r = resumenCuentasPorPagar([f("1", "aprobada", "2027-01-10", 1000), f("2", "aprobada", "2027-01-10", 300, { tipo_cbte: "NC" }), f("3", "aprobada", "2027-01-10", 50, { moneda: "USD" })], new Set(), HOY);
    expect(r.vencidas.total).toEqual({ ARS: 700, USD: 50 });
  });
  it("pendientes de OP: aprobadas que no están en una OP activa", () => {
    const r = resumenCuentasPorPagar([f("1", "aprobada", "2027-02-01"), f("2", "aprobada", "2027-02-01"), f("3", "programada", "2027-02-01")], new Set(["2"]), HOY);
    expect(r.pendientesOp.n).toBe(1);
  });
  it("las pagadas, rechazadas y duplicadas no cuentan; las sin aprobar y en revisión van aparte", () => {
    const r = resumenCuentasPorPagar([f("1", "pagada", "2027-01-01"), f("2", "rechazada", "2027-01-01"), f("3", "duplicada", "2027-01-01"), f("4", "subida", "2027-01-01"), f("5", "en_revision", "2027-01-01")], new Set(), HOY);
    expect(r.vencidas.n).toBe(0); expect(r.porAprobar.n).toBe(1); expect(r.enRevision.n).toBe(1);
  });
  it("sin fecha de vencimiento queda en su propia celda", () => expect(resumenCuentasPorPagar([f("1", "aprobada", null)], new Set(), HOY).sinVencimiento.n).toBe(1));
  it("sumarDias cruza meses y años", () => { expect(sumarDias("2026-12-25", 10)).toBe("2027-01-04"); expect(sumarDias("2028-02-28", 1)).toBe("2028-02-29"); });
});

describe("traducirErrorRpc", () => {
  it("traduce permisos, reglas de negocio y errores técnicos", () => {
    expect(traducirErrorRpc(null)).toBeNull();
    expect(traducirErrorRpc({ code: "42501", message: "No tenés permiso para aprobar una OP de este monto" })).toEqual({ status: 403, error: "No tenés permiso para aprobar una OP de este monto" });
    expect(traducirErrorRpc({ code: "42501", message: "permission denied for table x" })?.error).toBe("No tenés permiso para hacer esto.");
    expect(traducirErrorRpc({ code: "P0001", message: "El pago excede el saldo" })).toEqual({ status: 400, error: "El pago excede el saldo" });
    expect(traducirErrorRpc({ code: "23505" })?.status).toBe(409);
    expect(traducirErrorRpc({ code: "XX000", message: "secreto interno" })).toEqual({ status: 500, error: "No se pudo completar la operación. Probá de nuevo." });
  });
});
