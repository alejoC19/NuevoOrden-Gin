import type { SupabaseClient } from "@supabase/supabase-js";

const SELECT = "id, empresa_id, proveedor_id, tipo_cbte, letra, punto_venta, numero, fecha_emision, neto, iva, percepciones, otros_tributos, total, concepto, detalle_impositivo, percepciones_proveedor, exportada_bejerman, semana_carga, estado, empresas(nombre), proveedores(razon_social, cuit, dias_pago)";

/** Facturas aprobadas o programadas de una empresa que van a la planilla (por defecto, las que no se exportaron todavía). */
export async function facturasParaExportar(sb: SupabaseClient, empresaId: string, incluirYa: boolean, semana?: string) {
  let q = sb.from("facturas").select(SELECT).eq("empresa_id", empresaId).in("estado", ["aprobada", "programada"]).order("fecha_emision").limit(5000);
  if (!incluirYa) q = q.is("exportada_bejerman", null);
  if (semana?.trim()) q = q.eq("semana_carga", semana.trim().toUpperCase());
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function mapaCodigos(sb: SupabaseClient, empresaId: string) {
  const { data } = await sb.from("proveedor_codigos_bejerman").select("empresa_id, proveedor_id, codigo").eq("empresa_id", empresaId).limit(20000);
  return new Map((data ?? []).map((c) => [`${c.empresa_id}|${c.proveedor_id}`, c.codigo as string]));
}
