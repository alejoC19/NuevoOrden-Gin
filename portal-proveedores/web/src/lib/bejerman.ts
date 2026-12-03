// Export a Bejerman: planilla de carga de compras (una fila por alícuota de IVA de cada comprobante).
// Port de gestion_cc_compras/compras/bejerman.py. El formato vive en bejerman_layout.json (misma copia que la de escritorio).
// Reglas:
// - Un comprobante con dos alícuotas de IVA se carga dos veces, una por cada porcentaje.
// - Las percepciones y el no gravado van una sola vez (en la primera fila del comprobante).
// - Las notas de crédito van con importes negativos.
// - Si falta un dato para Bejerman, la factura NO se exporta y se informa el motivo.
import layoutJson from "./bejerman_layout.json";

export type Layout = typeof layoutJson;
export const LAYOUT: Layout = layoutJson;

const TASAS = [0, 2.5, 5, 10.5, 21, 27];
const LETRAS = ["A", "B", "C", "M"];
const TOLERANCIA = 1.0;
const r2 = (n: number) => Math.round(n * 100) / 100;
const num = (x: unknown) => Number(x ?? 0);

export class ErrorExport extends Error {}

export interface DetalleImpositivo {
  alicuotas?: { tasa: number; neto: number; iva: number }[];
  no_gravado?: number;
  percepciones?: { tipo: string; importe: number }[];
}
export interface FacturaBej {
  id: string; empresa_id: string; proveedor_id: string; tipo_cbte: string; letra: string | null;
  punto_venta: number; numero: number; fecha_emision: string;
  neto: number | string; iva: number | string; percepciones: number | string; otros_tributos: number | string; total: number | string;
  concepto: string | null; detalle_impositivo: DetalleImpositivo | null; exportada_bejerman?: string | null;
  proveedores: { razon_social: string; cuit: string; dias_pago: number | null };
  empresas: { nombre: string };
}
export type Fila = Record<string, string | number | Date>;

export function desglose(f: FacturaBej, tol = TOLERANCIA) {
  const det = f.detalle_impositivo ?? {};
  let alic: [number, number, number][];
  if (det.alicuotas?.length) {
    alic = det.alicuotas.map((a) => [num(a.tasa), num(a.neto), num(a.iva)]);
  } else {
    const neto = num(f.neto), iva = num(f.iva);
    const tasa = TASAS.find((t) => Math.abs((neto * t) / 100 - iva) <= tol);
    if (tasa === undefined) throw new ErrorExport("el IVA no coincide con una alícuota estándar (21, 10,5, 27…): cargá el desglose por alícuota");
    alic = [[tasa, neto, iva]];
  }
  const noGrav = det.no_gravado !== undefined ? num(det.no_gravado) : num(f.otros_tributos);
  let perc: [string, number][];
  if (det.percepciones?.length) perc = det.percepciones.map((p) => [p.tipo, num(p.importe)]);
  else if (num(f.percepciones) !== 0) throw new ErrorExport("falta el desglose de percepciones (IVA / IIBB CABA / Ganancias)");
  else perc = [];
  const suma = alic.reduce((a, x) => a + x[1] + x[2], 0) + noGrav + perc.reduce((a, p) => a + p[1], 0);
  if (Math.abs(suma - num(f.total)) > tol) throw new ErrorExport(`el desglose suma ${suma.toFixed(2)} y el total es ${num(f.total).toFixed(2)}`);
  return { alic, noGrav, perc };
}

export function filasFactura(f: FacturaBej, codigoProveedor: string | undefined, layout: Layout = LAYOUT): Fila[] {
  if (!codigoProveedor) throw new ErrorExport(`falta el código de Bejerman de «${f.proveedores.razon_social}» en ${f.empresas.nombre}`);
  if (!f.concepto) throw new ErrorExport("falta el concepto (código de Bejerman)");
  const tipo = f.tipo_cbte;
  const letra = f.letra || (LETRAS.includes(tipo) ? tipo : null);
  if (!letra) throw new ErrorExport("falta la letra del comprobante");
  const { alic, noGrav, perc } = desglose(f);

  const signo = tipo === "NC" ? -1 : 1;
  const fijos = layout.valores_fijos;
  const cfgPerc = layout.percepciones as Record<string, { codigo: string | null; columna: string }>;
  const emision = new Date(f.fecha_emision + "T00:00:00Z");
  const fvto = new Date(emision.getTime() + num(f.proveedores.dias_pago) * 86400000);
  const comprobantes = layout.comprobantes as Record<string, string>;
  const conceptos = layout.conceptos as Record<string, string>;
  const base: Fila = {
    fecha: emision, comprobante: comprobantes[tipo], letra,
    pv: String(f.punto_venta).padStart(5, "0"), numero: String(f.numero).padStart(8, "0"),
    condicion_pago: fijos.condicion_pago, moneda: fijos.moneda,
    // Con ceros adelante (ej. 000704) se escribe como texto, tal cual está en Bejerman; sin ceros, como número (igual que el modelo)
    cod_proveedor: /^[1-9]\d*$/.test(codigoProveedor) ? Number(codigoProveedor) : codigoProveedor,
    razon_social: f.proveedores.razon_social, documento: Number(f.proveedores.cuit),
    tipo_item: fijos.tipo_item, codigo: f.concepto, producto: conceptos[f.concepto] ?? f.concepto,
    cant1: 1, cant2: 0, total: r2(signo * num(f.total)), fvto, cod_caja: "",
  };
  for (const k of ["p_iva", "p_iibb", "p_gcias", "otros"]) { base[k + "_cod"] = ""; base[k + "_imp"] = 0; }

  return alic.map(([, neto, iva], i) => {
    const fila: Fila = { ...base, precio: r2(signo * neto), neto_item: r2(signo * neto), iva_item: r2(signo * iva) };
    if (i === 0) {
      for (const [tipoP, importe] of perc) {
        const c = cfgPerc[tipoP];
        if (!c) throw new ErrorExport(`percepción desconocida «${tipoP}»`);
        if (!c.codigo) throw new ErrorExport(`falta el código de Bejerman de la percepción ${tipoP} en bejerman_layout.json`);
        if (fila[c.columna + "_cod"]) throw new ErrorExport(`hay más de una percepción ${tipoP} (la planilla admite una por tipo)`);
        fila[c.columna + "_cod"] = c.codigo; fila[c.columna + "_imp"] = r2(signo * importe);
      }
      if (noGrav) { fila.otros_cod = fijos.no_gravado_codigo; fila.otros_imp = r2(signo * noGrav); }
    }
    return fila;
  });
}

export type FormatoCuit = "numero" | "texto" | "guiones";

/** Cómo va el CUIT en la columna «Documento»: número (como el modelo), texto sin guiones o texto con guiones (30-70956507-5). */
export function aplicarFormatoCuit(filas: Fila[], formato: FormatoCuit): Fila[] {
  if (formato === "numero") return filas;
  return filas.map((f) => {
    const c = String(f.documento).replace(/\D/g, "");
    return { ...f, documento: formato === "guiones" ? `${c.slice(0, 2)}-${c.slice(2, 10)}-${c.slice(10)}` : c };
  });
}

export interface ResultadoExport { filas: Fila[]; exportadas: string[]; errores: string[] }

/** `codigos`: «empresa_id|proveedor_id» → código de Bejerman. Las que fallan se informan y no se exportan. */
export function prepararExport(facturas: FacturaBej[], codigos: Map<string, string>, layout: Layout = LAYOUT): ResultadoExport {
  const r: ResultadoExport = { filas: [], exportadas: [], errores: [] };
  const orden = [...facturas].sort((a, b) => a.fecha_emision.localeCompare(b.fecha_emision) || a.punto_venta - b.punto_venta || a.numero - b.numero);
  for (const f of orden) {
    try {
      r.filas.push(...filasFactura(f, codigos.get(`${f.empresa_id}|${f.proveedor_id}`), layout));
      r.exportadas.push(f.id);
    } catch (e) {
      if (!(e instanceof ErrorExport)) throw e;
      r.errores.push(`${f.tipo_cbte} ${String(f.punto_venta).padStart(4, "0")}-${String(f.numero).padStart(8, "0")} (${f.proveedores.razon_social}): ${e.message}`);
    }
  }
  return r;
}

const numAr = (s: string) => { const t = s.trim(); return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); };

/** Texto de la pantalla → detalle_impositivo.  alicuotas: «27:221337,33:59761,08; 21:…»  percepciones: «IVA:6640,12; IIBB_CABA:6640,12» */
export function parsearDesglose(alicuotas: string, noGravado: string, percepciones: string): DetalleImpositivo {
  const out: DetalleImpositivo = { alicuotas: [], percepciones: [] };
  for (const parte of alicuotas.split(";").map((p) => p.trim()).filter(Boolean)) {
    const t = parte.split(":");
    if (t.length !== 3) throw new Error(`Alícuota mal escrita: «${parte}» (usá tasa:neto:iva)`);
    out.alicuotas!.push({ tasa: numAr(t[0]), neto: numAr(t[1]), iva: numAr(t[2]) });
  }
  if (!out.alicuotas!.length) throw new Error("Cargá al menos una alícuota (aunque sea 0).");
  if (noGravado.trim()) out.no_gravado = numAr(noGravado);
  for (const parte of percepciones.split(";").map((p) => p.trim()).filter(Boolean)) {
    const t = parte.split(":");
    if (t.length !== 2) throw new Error(`Percepción mal escrita: «${parte}» (usá TIPO:importe)`);
    out.percepciones!.push({ tipo: t[0].trim().toUpperCase(), importe: numAr(t[1]) });
  }
  for (const v of [...out.alicuotas!.flatMap((a) => [a.tasa, a.neto, a.iva]), ...out.percepciones!.map((p) => p.importe), out.no_gravado ?? 0]) {
    if (!Number.isFinite(v)) throw new Error("Hay un importe que no es un número.");
  }
  return out;
}
