import { describe, it, expect } from "vitest";
import { leerProveedoresCsv, parsearCsv } from "@/lib/csv";
import { cuitValido } from "@/lib/cuit";

describe("cuitValido", () => {
  it("acepta CUIT reales con y sin guiones", () => {
    expect(cuitValido("30708039442")).toBe(true);
    expect(cuitValido("30-68710413-3")).toBe(true);
  });
  it("rechaza dígito verificador malo y largo incorrecto", () => {
    expect(cuitValido("30708039443")).toBe(false);
    expect(cuitValido("123")).toBe(false);
  });
});

describe("leerProveedoresCsv", () => {
  const cab = "CUIT;Razón Social;E-mail;Concepto\n";
  it("lee CSV con ; BOM y comillas", () => {
    const r = leerProveedoresCsv("﻿" + cab + '30-70803944-2;"Pérez; Hnos ""SA""";ventas@Perez.com;Limpieza\n');
    expect(r.errores).toEqual([]);
    expect(r.validas[0]).toMatchObject({ cuit: "30708039442", razon_social: 'Pérez; Hnos "SA"', email: "ventas@perez.com", concepto_default: "Limpieza", centro_costo_default: null });
  });
  it("lee días de pago y rechaza valores inválidos", () => {
    expect(leerProveedoresCsv("cuit;nombre;mail;días de pago\n30687104133;B;a@b.com;30\n").validas[0].dias_pago).toBe(30);
    expect(leerProveedoresCsv("cuit;nombre;mail;días de pago\n30687104133;B;a@b.com;treinta\n").errores[0].motivo).toMatch(/Días de pago/);
  });
  it("lee CSV con comas", () => {
    expect(leerProveedoresCsv("cuit,nombre,mail\n30687104133,Borders SA,a@b.com\n").validas).toHaveLength(1);
  });
  it("reporta filas inválidas sin frenar las buenas", () => {
    const r = leerProveedoresCsv(cab + "30708039443;X;x@x.com;\n30687104133;;y@y.com;\n30687104133;Y;malmail;\n30687104133;Ok;ok@ok.com;\n30687104133;Dup;dup@ok.com;\n");
    expect(r.validas).toHaveLength(1);
    expect(r.errores.map((e) => e.linea)).toEqual([2, 3, 4, 6]);
    expect(r.errores[3].motivo).toMatch(/repetido/);
  });
  it("avisa si falta una columna obligatoria o el archivo está vacío", () => {
    expect(leerProveedoresCsv("cuit;nombre\n1;2\n").errores[0].motivo).toMatch(/email/);
    expect(leerProveedoresCsv("").errores).toHaveLength(1);
  });
  it("parsearCsv respeta saltos de línea dentro de comillas", () => {
    expect(parsearCsv('a;b\n"x\ny";z\n')).toEqual([["a", "b"], ["x\ny", "z"]]);
  });
});
