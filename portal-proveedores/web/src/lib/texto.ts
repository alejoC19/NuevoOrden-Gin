// Último recurso antes de la carga manual: sacar datos del texto del PDF.
export interface DatosTexto {
  cuits: string[];
  puntoVenta?: number;
  numero?: number;
  fechaEmision?: string;
  cae?: string;
  total?: number;
  /** Letra, solo en liquidaciones de servicios públicos (ej. AySA «A17»): se cargan como factura A o B. */
  tipo?: "A" | "B";
  /** Desglose de la tabla «Tasas e Impuestos» de la liquidación (solo AySA y similares). */
  neto?: number;
  iva?: number;
  percepciones?: number;
  otrosTributos?: number;
  /** Percepciones por tipo (IVA, IIBB_CABA, GANANCIAS), para precargar el desglose de Bejerman. */
  percepcionesDetalle?: { tipo: "IVA" | "IIBB_CABA" | "GANANCIAS"; importe: number }[];
}

const numAr = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));

export function extraerDatosDeTexto(texto: string): DatosTexto {
  const t = texto.replace(/\s+/g, " ");
  const cuits = [...t.matchAll(/\b(\d{2})-?(\d{8})-?(\d)\b/g)].map((m) => m[1] + m[2] + m[3]);
  const out: DatosTexto = { cuits: [...new Set(cuits)] };
  const pv = t.match(/Punto de Venta:?\s*(\d{1,5})/i);
  if (pv) out.puntoVenta = Number(pv[1]);
  const nro = t.match(/Comp\.?\s*Nro:?\s*(\d{1,8})/i);
  if (nro) out.numero = Number(nro[1]);
  const f = t.match(/Fecha de Emisi[oó]n:?\s*(\d{2})\/(\d{2})\/(\d{4})/i);
  if (f) out.fechaEmision = `${f[3]}-${f[2]}-${f[1]}`;
  const cae = t.match(/CAE\s*N[°ºo.]*:?\s*(\d{14})/i);
  if (cae) out.cae = cae[1];
  const tot = t.match(/Importe Total:?\s*\$?\s*([\d.]+,\d{2})/i);
  if (tot) out.total = numAr(tot[1]);
  // Liquidación de servicios públicos (ej. AySA): «LSP … A17 N° 0106A12511530», «C.E.S.P: …», «Total a debitar $ …»
  const lsp = t.match(/LSP\b.{0,80}?\b([AB])\s?1[78]\s+N[°ºo.]*\s*(\d{4})[A-Z](\d{8})\b/i);
  if (lsp) { out.tipo = lsp[1].toUpperCase() as "A" | "B"; out.puntoVenta ??= Number(lsp[2]); out.numero ??= Number(lsp[3]); }
  const cesp = t.match(/C\.?E\.?S\.?P\.?:?\s*(\d{14})/i);
  if (cesp) out.cae ??= cesp[1];
  const deb = t.match(/Total a debitar(?: el \d{2}\/\d{2}\/\d{4})?\s*\$?\s*([\d.]+,\d{2})/i);
  if (deb) out.total ??= numAr(deb[1]);
  // Tabla «Tasas e Impuestos»: «IVA Base 27.000% 221.337,33 59.761,08», «Perc. IVA 3.000% base importe», «Financiamiento ERAS …»
  const ivaBase = t.match(/IVA Base\s+[\d.]+%\s*([\d.]+,\d{2})\s+([\d.]+,\d{2})/i);
  if (ivaBase) {
    out.neto = numAr(ivaBase[1]);
    out.iva = numAr(ivaBase[2]);
    const suma = (re: RegExp) => Math.round([...t.matchAll(re)].reduce((a, m) => a + numAr(m[1]), 0) * 100) / 100;
    const detalle: NonNullable<DatosTexto["percepcionesDetalle"]> = [];
    for (const [tipo, nombre] of [["IVA", "IVA"], ["IIBB_CABA", "IIBB(?: CABA)?"], ["GANANCIAS", "Gananc[a-z]*"]] as const) {
      const m = t.match(new RegExp(`Perc\\.\\s*${nombre}\\s+[\\d.]+%\\s*[\\d.]+,\\d{2}\\s+([\\d.]+,\\d{2})`, "i"));
      if (m) detalle.push({ tipo, importe: numAr(m[1]) });
    }
    if (detalle.length) out.percepcionesDetalle = detalle;
    out.percepciones = suma(/Perc\.[^%\d]*[\d.]+%\s*[\d.]+,\d{2}\s+([\d.]+,\d{2})/gi);
    out.otrosTributos = suma(/Financiamiento[^%\d]*[\d.]+%\s*[\d.]+,\d{2}\s+([\d.]+,\d{2})/gi);
  }
  return out;
}
