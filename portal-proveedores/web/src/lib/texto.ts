// Último recurso antes de la carga manual: sacar datos del texto del PDF.
export interface DatosTexto {
  cuits: string[];
  puntoVenta?: number;
  numero?: number;
  fechaEmision?: string;
  cae?: string;
  total?: number;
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
  return out;
}
