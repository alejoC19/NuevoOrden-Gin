// Estados de factura y colores (un solo lugar). 'subida' = recibida. Los estados de pago/OP completos llegan en la Fase 4.
export const ESTADOS = ["subida", "en_revision", "duplicada", "validada", "observada", "rechazada", "aprobada", "programada", "pagada", "huerfana"] as const;
export const COLOR_ESTADO: Record<string, string> = {
  subida: "bg-gray-500", en_revision: "bg-orange-600", duplicada: "bg-slate-500", validada: "bg-blue-600", observada: "bg-amber-600",
  rechazada: "bg-red-600", aprobada: "bg-emerald-600", programada: "bg-teal-600", pagada: "bg-emerald-800", huerfana: "bg-purple-600",
};
export const ETIQUETA_ESTADO: Record<string, string> = { en_revision: "en revisión", huerfana: "huérfana" };
export const etiquetaEstado = (e: string) => ETIQUETA_ESTADO[e] ?? e;
export const ORIGENES = ["portal", "mail"] as const;
