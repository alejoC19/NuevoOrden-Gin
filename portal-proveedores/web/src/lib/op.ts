// Órdenes de pago: llamadas a las funciones de la base (crear_op, aprobar_op, programar_op, registrar_pago, anular_op).
// Cada función se autoriza adentro con la RLS/roles del usuario; acá solo se traducen los errores para mostrarlos.
export const ACCIONES_OP = ["aprobar", "programar", "pago", "anular"] as const;
export type AccionOp = (typeof ACCIONES_OP)[number];
export const MEDIOS_PAGO = [["transferencia", "Transferencia"], ["cheque", "Cheque"], ["cheque_electronico", "Cheque electrónico"], ["debito_automatico", "Débito automático"], ["efectivo", "Efectivo"], ["otro", "Otro"]] as const;
export const ESTADOS_OP = ["propuesta", "aprobada", "programada", "pagada", "anulada"] as const;
export const COLOR_OP: Record<string, string> = { propuesta: "bg-gray-500", emitida: "bg-gray-500", aprobada: "bg-emerald-600", programada: "bg-teal-600", pagada: "bg-emerald-800", anulada: "bg-red-600" };

/** Error de PostgREST → estado HTTP y mensaje. 42501 = sin permiso; P0001 = regla de negocio (el mensaje ya está en castellano). */
export function traducirErrorRpc(e: { code?: string; message?: string } | null): { status: number; error: string } | null {
  if (!e) return null;
  if (e.code === "42501") return { status: 403, error: e.message && !e.message.startsWith("permission denied") ? e.message : "No tenés permiso para hacer esto." };
  if (e.code === "P0001") return { status: 400, error: e.message ?? "No se pudo completar la operación." };
  if (e.code === "23505") return { status: 409, error: "Alguna de las facturas ya está en otra orden de pago activa." };
  return { status: 500, error: "No se pudo completar la operación. Probá de nuevo." };
}
