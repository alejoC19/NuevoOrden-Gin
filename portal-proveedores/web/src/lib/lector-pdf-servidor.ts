// Texto de un PDF en el SERVIDOR (pdf-parse). Sirve para el flujo de mail (Fase 7), donde no hay navegador que lea el PDF.
// No lee el QR (eso lo hace el navegador con pdfjs + jsQR). Los PDF escaneados (imagen) dan texto vacío → OCR.
import { PDFParse } from "pdf-parse";

export async function textoDePdf(bytes: Uint8Array): Promise<string> {
  const parser = new PDFParse({ data: bytes });
  try {
    const r = await parser.getText();
    return r.text ?? "";
  } finally {
    await parser.destroy().catch(() => {});
  }
}
