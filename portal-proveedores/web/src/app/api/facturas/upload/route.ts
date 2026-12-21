import { subirFactura } from "@/lib/ingesta";

// POST multipart: pdf (+ xml opcional) + datos del comprobante. Ver lib/ingesta.ts.
export const POST = subirFactura;
