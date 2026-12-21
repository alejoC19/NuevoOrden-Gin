// Transiciones de estado que puede hacer Compras desde la bandeja (igual que gestion_cc_compras/flujo.py).
export const TRANSICIONES: Record<string, string[]> = {
  subida: ["aprobada", "observada", "rechazada"],
  validada: ["aprobada", "observada", "rechazada"],
  observada: ["aprobada", "rechazada"],
  en_revision: ["aprobada", "observada", "rechazada"],
  duplicada: ["rechazada"],
};
export const REQUIERE_MOTIVO = ["observada", "rechazada"];

/** Devuelve el cambio a aplicar o un mensaje de error para mostrar. */
export function cambioDeEstado(actual: string, nuevo: string, motivo?: string | null): { estado: string; motivo_observacion: string | null } | { error: string } {
  if (!(TRANSICIONES[actual] ?? []).includes(nuevo)) return { error: `No se puede pasar de «${actual}» a «${nuevo}».` };
  const m = (motivo ?? "").trim();
  if (REQUIERE_MOTIVO.includes(nuevo) && !m) return { error: "Tenés que escribir el motivo." };
  return { estado: nuevo, motivo_observacion: m || null };
}
