// Filtros de la Bandeja de Compras (los usa la pantalla y el Excel, para que coincidan).
export interface Filtros { empresa?: string; estado?: string; origen?: string; proveedor?: string; mes?: string; desde?: string; hasta?: string }

/** Primer y último día de un mes AAAA-MM; null si el formato no es válido. */
export function rangoDeMes(mes?: string | null): { desde: string; hasta: string } | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(mes ?? "");
  if (!m) return null;
  const ultimo = new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate();
  return { desde: `${mes}-01`, hasta: `${mes}-${String(ultimo).padStart(2, "0")}` };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function aplicarFiltros<Q extends { eq: any; gte: any; lte: any }>(q: Q, f: Filtros): Q {
  if (f.empresa) q = q.eq("empresa_id", f.empresa);
  if (f.estado) q = q.eq("estado", f.estado);
  if (f.origen) q = q.eq("origen", f.origen);
  if (f.proveedor) q = q.eq("proveedor_id", f.proveedor);
  const mes = rangoDeMes(f.mes);
  if (mes) q = q.gte("fecha_emision", mes.desde).lte("fecha_emision", mes.hasta);
  if (f.desde) q = q.gte("fecha_emision", f.desde);
  if (f.hasta) q = q.lte("fecha_emision", f.hasta);
  return q;
}
