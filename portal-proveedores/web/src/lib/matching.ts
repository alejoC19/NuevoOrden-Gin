// Matching facturas ↔ pagos programados. Solo SUGIERE; la persona confirma cada vínculo.
export interface PagoMatch { empresa_id: string; moneda: string; monto: number; fecha_vencimiento: string; proveedor_id: string | null; proveedor_nombre: string | null }
export interface FacturaMatch { id: string; empresa_id: string; proveedor_id: string; proveedor: string; tipo_cbte: string; total: number; moneda: string; fecha_emision: string | null; fecha_vencimiento: string | null; estado: string }
export interface Sugerencia { score: number; motivos: string[] }

const RUIDO = new Set(["sa", "s", "a", "srl", "sas", "sociedad", "anonima", "de", "del", "la", "el", "los", "las", "y", "e", "sh", "cia", "ca"]);
export function tokens(s: string | null | undefined): string[] {
  return (s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((t) => t && !RUIDO.has(t));
}
export function similitudNombre(a: string | null | undefined, b: string | null | undefined): number {
  const A = new Set(tokens(a)), B = new Set(tokens(b));
  if (!A.size || !B.size) return 0;
  // Una abreviatura (≥3 letras) que es prefijo de la otra palabra cuenta como coincidencia (arg ↔ argentina).
  const igual = (x: string, y: string) => x === y || (Math.min(x.length, y.length) >= 3 && (x.startsWith(y) || y.startsWith(x)));
  let comunes = 0; for (const t of A) if ([...B].some((u) => igual(t, u))) comunes++;
  return comunes / Math.min(A.size, B.size);
}
const dias = (a: string, b: string) => Math.abs((Date.parse(a) - Date.parse(b)) / 86400000);

/** Puntaje 0–100: proveedor (50) + monto (30) + fecha (20). Facturas de otra empresa/moneda, NC y estados descartados no puntúan. */
export function puntuar(p: PagoMatch, f: FacturaMatch): Sugerencia | null {
  if (f.empresa_id !== p.empresa_id || f.moneda !== p.moneda || f.tipo_cbte === "NC" || ["rechazada", "duplicada", "huerfana"].includes(f.estado)) return null;
  const motivos: string[] = []; let score = 0;
  if (p.proveedor_id && p.proveedor_id === f.proveedor_id) { score += 50; motivos.push("mismo proveedor"); }
  else { const s = similitudNombre(p.proveedor_nombre, f.proveedor); if (s >= 0.5) { score += Math.round(50 * s); motivos.push(`nombre similar (${Math.round(s * 100)}%)`); } }
  if (p.monto > 0) {
    const d = Math.abs(f.total - p.monto) / p.monto;
    if (d <= 0.01) { score += 30; motivos.push("monto igual"); } else if (d <= 0.05) { score += 20; motivos.push("monto parecido (±5%)"); } else if (d <= 0.15) { score += 8; motivos.push("monto cercano (±15%)"); }
  } else score += 10;
  const ref = f.fecha_vencimiento ?? f.fecha_emision;
  if (ref) { const d = dias(ref, p.fecha_vencimiento); if (d <= 10) { score += 20; motivos.push("vence en fechas cercanas"); } else if (d <= 25) { score += 10; motivos.push("mismo mes aprox."); } }
  return { score, motivos };
}
export const UMBRAL = 50;
export function sugerir(p: PagoMatch, facturas: FacturaMatch[], max = 3): (FacturaMatch & Sugerencia)[] {
  return facturas.map((f) => ({ f, s: puntuar(p, f) })).filter((x): x is { f: FacturaMatch; s: Sugerencia } => !!x.s && x.s.score >= UMBRAL)
    .sort((a, b) => b.s.score - a.s.score).slice(0, max).map((x) => ({ ...x.f, ...x.s }));
}
