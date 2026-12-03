import { describe, it, expect } from "vitest";
import { cambioDeEstado } from "@/lib/flujo";

describe("cambioDeEstado", () => {
  it("aprueba desde subida o validada sin pedir motivo", () => {
    expect(cambioDeEstado("subida", "aprobada")).toEqual({ estado: "aprobada", motivo_observacion: null });
    expect(cambioDeEstado("validada", "aprobada")).toEqual({ estado: "aprobada", motivo_observacion: null });
  });
  it("observar y rechazar piden motivo", () => {
    expect(cambioDeEstado("subida", "observada")).toEqual({ error: "Tenés que escribir el motivo." });
    expect(cambioDeEstado("subida", "rechazada", "  Falta CAE ")).toEqual({ estado: "rechazada", motivo_observacion: "Falta CAE" });
  });
  it("no permite transiciones inválidas", () => {
    expect(cambioDeEstado("pagada", "aprobada")).toEqual({ error: "No se puede pasar de «pagada» a «aprobada»." });
    expect(cambioDeEstado("observada", "observada", "x")).toHaveProperty("error");
  });
});
