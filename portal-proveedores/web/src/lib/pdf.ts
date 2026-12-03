"use client";
// Lectura del PDF en el navegador: QR (pdfjs + jsQR) y texto.
import jsQR from "jsqr";
import { parseQrAfip, type DatosQr } from "./qr";

async function cargarPdfjs() {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  return pdfjs;
}

export async function leerPdf(file: File): Promise<{ qr: DatosQr | null; texto: string }> {
  const pdfjs = await cargarPdfjs();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  let qr: DatosQr | null = null;
  let texto = "";
  for (let i = 1; i <= Math.min(doc.numPages, 3); i++) {
    const page = await doc.getPage(i);
    texto += (await page.getTextContent()).items.map((it) => ("str" in it ? it.str : "")).join(" ") + " ";
    if (!qr) {
      for (const escala of [2, 3]) {
        const vp = page.getViewport({ scale: escala });
        const canvas = document.createElement("canvas");
        canvas.width = vp.width; canvas.height = vp.height;
        const ctx = canvas.getContext("2d")!;
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const res = jsQR(img.data, img.width, img.height);
        if (res) { qr = parseQrAfip(res.data); if (qr) break; }
      }
    }
  }
  return { qr, texto };
}
