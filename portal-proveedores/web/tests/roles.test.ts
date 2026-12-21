import { describe, expect, it } from "vitest";
import { algunoPuede, esRol, puedeHacer } from "../src/lib/roles";

describe("roles de back office", () => {
  it("dirección solo ve", () => {
    expect(puedeHacer("direccion", "ver")).toBe(true);
    expect(puedeHacer("direccion", "operar")).toBe(false);
    expect(puedeHacer("direccion", "administrar")).toBe(false);
  });
  it("operador y aprobador operan pero no administran", () => {
    for (const r of ["operador", "aprobador"] as const) {
      expect(puedeHacer(r, "operar")).toBe(true);
      expect(puedeHacer(r, "administrar")).toBe(false);
    }
  });
  it("solo admin administra", () => {
    expect(puedeHacer("admin", "administrar")).toBe(true);
  });
  it("el proveedor no tiene acceso de back office", () => {
    expect(puedeHacer("proveedor", "ver")).toBe(false);
    expect(puedeHacer(null, "ver")).toBe(false);
  });
  it("algunoPuede mira todos los roles del usuario", () => {
    expect(algunoPuede(["direccion", "operador"], "operar")).toBe(true);
    expect(algunoPuede([], "ver")).toBe(false);
  });
  it("esRol valida", () => {
    expect(esRol("admin")).toBe(true);
    expect(esRol("root")).toBe(false);
  });
});
