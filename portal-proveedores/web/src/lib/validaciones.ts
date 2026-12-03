// Validaciones al subir una factura. Se ejecutan en el servidor (y se reusan en el form).
import type { TipoCbte } from "./qr";

export interface DatosFactura {
  tipoCbte: TipoCbte;
  puntoVenta: number;
  numero: number;
  fechaEmision: string; // AAAA-MM-DD
  neto: number;
  iva: number;
  percepciones: number;
  otrosTributos: number;
  total: number;
  cuitEmisor?: string | null;   // leído del QR/PDF; si no hay, es carga manual
  cuitReceptor?: string | null;
}

export interface ContextoValidacion {
  cuitProveedor: string;
  cuitEmpresa: string | null; // null = empresa con CUIT pendiente de cargar
  hoy: string;                // AAAA-MM-DD
  tolerancia: number;         // redondeo permitido en pesos
}

const soloDigitos = (s: string) => s.replace(/\D/g, "");

export function validarFactura(d: DatosFactura, ctx: ContextoValidacion): string[] {
  const e: string[] = [];
  if (d.cuitEmisor && soloDigitos(d.cuitEmisor) !== ctx.cuitProveedor)
    e.push("El CUIT emisor de la factura no coincide con tu CUIT.");
  if (d.cuitReceptor && ctx.cuitEmpresa && soloDigitos(d.cuitReceptor) !== ctx.cuitEmpresa)
    e.push("El CUIT receptor de la factura no coincide con el de la empresa elegida.");
  if (!(d.total > 0)) e.push("El total debe ser mayor a cero.");
  const suma = d.neto + d.iva + d.percepciones + d.otrosTributos;
  if (Math.abs(suma - d.total) > ctx.tolerancia)
    e.push(`El total no coincide con neto + IVA + tributos (suma ${suma.toFixed(2)}, total ${d.total.toFixed(2)}).`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.fechaEmision) || Number.isNaN(Date.parse(d.fechaEmision)))
    e.push("La fecha de emisión no es válida.");
  else if (d.fechaEmision > ctx.hoy) e.push("La fecha de emisión no puede ser futura.");
  if (!Number.isInteger(d.puntoVenta) || d.puntoVenta <= 0) e.push("El punto de venta no es válido.");
  if (!Number.isInteger(d.numero) || d.numero <= 0) e.push("El número de comprobante no es válido.");
  return e;
}

// validar_cae(): Fase 2, constatación contra ARCA (WSCDC). Por ahora no bloquea.
export async function validarCae(_cae: string, _datos: DatosFactura): Promise<{ ok: boolean; detalle?: string }> {
  return { ok: true, detalle: "Constatación de CAE pendiente (fase 2)" };
}
