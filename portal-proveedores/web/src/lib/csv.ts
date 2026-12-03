// Importación de proveedores desde CSV (export del maestro de Bejerman).
// El layout exacto del export aún no está definido: se aceptan varios nombres de columna.
import { cuitValido, soloDigitos } from "./cuit";

export interface FilaProveedor {
  cuit: string; razon_social: string; email: string;
  condicion_iva: string | null; dias_pago: number | null; concepto_default: string | null; centro_costo_default: string | null;
}
export interface ResultadoCsv { validas: FilaProveedor[]; errores: { linea: number; motivo: string }[] }

const ALIAS: Record<keyof FilaProveedor, string[]> = {
  cuit: ["cuit", "cuit/cuil", "nro cuit", "nrocuit", "documento"],
  razon_social: ["razon_social", "razon social", "razón social", "nombre", "proveedor", "denominacion", "denominación"],
  email: ["email", "e-mail", "mail", "correo", "correo electronico", "correo electrónico"],
  condicion_iva: ["condicion_iva", "condicion iva", "condición iva", "cond. iva", "iva"],
  dias_pago: ["dias_pago", "dias de pago", "días de pago", "condicion de pago", "condición de pago", "plazo"],
  concepto_default: ["concepto_default", "concepto", "concepto default"],
  centro_costo_default: ["centro_costo_default", "centro de costo", "centro_costo", "cc", "centro costo"],
};
const norm = (s: string) => s.trim().toLowerCase();

// Parser CSV mínimo: separador , o ; (se detecta), comillas dobles, BOM.
export function parsearCsv(texto: string): string[][] {
  const t = texto.replace(/^﻿/, "");
  const primera = t.split(/\r?\n/, 1)[0] ?? "";
  const sep = (primera.match(/;/g)?.length ?? 0) > (primera.match(/,/g)?.length ?? 0) ? ";" : ",";
  const filas: string[][] = []; let fila: string[] = []; let campo = ""; let comillas = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (comillas) {
      if (ch === '"' && t[i + 1] === '"') { campo += '"'; i++; }
      else if (ch === '"') comillas = false;
      else campo += ch;
    } else if (ch === '"') comillas = true;
    else if (ch === sep) { fila.push(campo); campo = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && t[i + 1] === "\n") i++;
      fila.push(campo); campo = "";
      if (fila.some((c) => c.trim() !== "")) filas.push(fila);
      fila = [];
    } else campo += ch;
  }
  fila.push(campo);
  if (fila.some((c) => c.trim() !== "")) filas.push(fila);
  return filas;
}

export function leerProveedoresCsv(texto: string): ResultadoCsv {
  const filas = parsearCsv(texto);
  const res: ResultadoCsv = { validas: [], errores: [] };
  if (filas.length < 2) { res.errores.push({ linea: 1, motivo: "El archivo está vacío o no tiene filas de datos." }); return res; }
  const cab = filas[0].map(norm);
  const idx = {} as Record<keyof FilaProveedor, number>;
  for (const k of Object.keys(ALIAS) as (keyof FilaProveedor)[]) idx[k] = cab.findIndex((h) => ALIAS[k].includes(h));
  for (const k of ["cuit", "razon_social", "email"] as const)
    if (idx[k] < 0) res.errores.push({ linea: 1, motivo: `Falta la columna "${k}" (se aceptan: ${ALIAS[k].join(", ")}).` });
  if (res.errores.length) return res;

  const vistos = new Set<string>();
  filas.slice(1).forEach((f, i) => {
    const linea = i + 2;
    const get = (k: keyof FilaProveedor) => (idx[k] >= 0 ? (f[idx[k]] ?? "").trim() : "");
    const cuit = soloDigitos(get("cuit"));
    const email = get("email").toLowerCase();
    if (!cuitValido(cuit)) return res.errores.push({ linea, motivo: `CUIT inválido: "${get("cuit")}".` });
    if (vistos.has(cuit)) return res.errores.push({ linea, motivo: `CUIT repetido en el archivo: ${cuit}.` });
    if (!get("razon_social")) return res.errores.push({ linea, motivo: "Falta la razón social." });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.errores.push({ linea, motivo: `Email inválido: "${get("email")}".` });
    const dias = get("dias_pago");
    if (dias && !/^\d{1,3}$/.test(dias)) return res.errores.push({ linea, motivo: `Días de pago inválidos: "${dias}".` });
    vistos.add(cuit);
    res.validas.push({
      cuit, razon_social: get("razon_social"), email,
      condicion_iva: get("condicion_iva") || null, dias_pago: dias ? Number(dias) : null, concepto_default: get("concepto_default") || null, centro_costo_default: get("centro_costo_default") || null,
    });
  });
  return res;
}
