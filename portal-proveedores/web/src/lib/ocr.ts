// OCR para PDF/imágenes escaneados. El proveedor está POR DEFINIR (Mindee, Google Document AI o AWS Textract):
// se implementa `ProveedorOcr` y se registra en obtenerOcr() según la variable OCR_PROVIDER. Mientras no haya
// ninguno configurado, devuelve null y el pipeline deja la factura en revisión humana.
import type { DatosLeidos } from "./lectura";

export interface ResultadoOcr { datos: Partial<DatosLeidos>; confianza: number }
export interface ProveedorOcr { nombre: string; leer(bytes: Uint8Array, mime: string): Promise<ResultadoOcr | null> }

export function obtenerOcr(): ProveedorOcr | null {
  switch ((process.env.OCR_PROVIDER ?? "").toLowerCase()) {
    // case "mindee": return crearMindee(process.env.MINDEE_API_KEY!);
    default: return null;
  }
}
