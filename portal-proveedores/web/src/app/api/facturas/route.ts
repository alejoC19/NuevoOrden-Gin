import { subirFactura } from "@/lib/ingesta";

// Compatibilidad: la pantalla "Subir factura" sigue llamando a /api/facturas. Es el mismo handler que /api/facturas/upload.
export const POST = subirFactura;
