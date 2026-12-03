import { expect, type Page } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import QRCode from "qrcode";

export const PASSWORD = process.env.E2E_PASSWORD ?? "";
export const USUARIOS = {
  prov1: { email: "prov1@example.com", cuit: "30111111118" },
  prov2: { email: "prov2@example.com", cuit: "30222222229" },
};
export const CUIT_TAURUSMANIA = "30708039442";

/** Alertas de la app (Next agrega un role="alert" propio para anunciar rutas). */
export const alerta = (page: Page) => page.locator('[role="alert"]:not(#__next-route-announcer__)');

export async function login(page: Page, email: string, password = PASSWORD, esperarIngreso = true) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Ingresar" }).click();
  if (esperarIngreso) await page.waitForURL("**/facturas", { timeout: 30_000 });
}

export const numeroNuevo = () => Math.floor(Date.now() % 90_000_000) + Math.floor(Math.random() * 1000) + 1;
export const hoy = () => new Date().toISOString().slice(0, 10);

export interface OpcionesFactura {
  cuitEmisor: string; cuitReceptor?: string; numero: number; ptoVta?: number; tipoCmp?: number; importe?: number; fecha?: string; relleno?: string;
}

/** PDF de factura con el QR de ARCA (JSON en base64), como el de las facturas reales. */
export async function crearPdfConQr(o: OpcionesFactura): Promise<Buffer> {
  const datos = {
    ver: 1, fecha: o.fecha ?? hoy(), cuit: Number(o.cuitEmisor), ptoVta: o.ptoVta ?? 3, tipoCmp: o.tipoCmp ?? 1, nroCmp: o.numero,
    importe: o.importe ?? 1210, moneda: "PES", ctz: 1, tipoDocRec: 80, nroDocRec: Number(o.cuitReceptor ?? CUIT_TAURUSMANIA), tipoCodAut: "E", codAut: 71234567890123,
  };
  const url = "https://www.afip.gob.ar/fe/qr/?p=" + Buffer.from(JSON.stringify(datos)).toString("base64");
  const png = await QRCode.toBuffer(url, { margin: 4, scale: 6 });
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  page.drawText(`FACTURA A  Nro ${o.numero}  ${o.relleno ?? ""}`, { x: 50, y: 790, size: 12, font });
  page.drawImage(await pdf.embedPng(png), { x: 50, y: 560, width: 190, height: 190 });
  return Buffer.from(await pdf.save());
}

/** Sube un PDF desde la pantalla «Subir factura» y completa neto e IVA (el QR solo trae el total). */
export async function subirFactura(page: Page, pdf: Buffer, nombre = "factura.pdf", empresa = "Taurusmania S.A.") {
  await page.goto("/subir");
  await page.getByLabel("Empresa a la que facturás").selectOption({ label: empresa });
  await page.getByLabel(/Factura en PDF/).setInputFiles({ name: nombre, mimeType: "application/pdf", buffer: pdf });
  await expect(page.getByText("Leímos el QR de ARCA")).toBeVisible({ timeout: 60_000 });
  await page.getByLabel("Neto", { exact: true }).fill("1000");
  await page.getByLabel("IVA", { exact: true }).fill("210");
}

/** PDF sin QR, con el texto de una liquidación de servicios públicos (estilo AySA): lo lee el portal por texto. */
export async function crearPdfLiquidacion(o: { cuitEmisor: string; cuitReceptor?: string; numero: number }): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const f = (d: Date) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  const lineas = [
    `CUIT N ${o.cuitEmisor.replace(/(\d{2})(\d{8})(\d)/, "$1-$2-$3")}`,
    `LSP - LIQUIDACION DE SERVICIOS PUBLICOS A17 N 0003A${String(o.numero).padStart(8, "0")}`,
    `Fecha de emision: ${f(new Date())}`,
    `CUIT No. ${(o.cuitReceptor ?? CUIT_TAURUSMANIA).replace(/(\d{2})(\d{8})(\d)/, "$1-$2-$3")}`,
    "Tasas e Impuestos Alicuota Monto Base",
    "Financiamiento ERAS 1.000% 1.000,00 10,00",
    "IVA Base 27.000% 1.000,00 270,00",
    "Perc. IVA 3.000% 1.000,00 30,00",
    "Perc. IIBB CABA 3.000% 1.000,00 30,00",
    "Total Tasas e Impuestos $ 340,00",
    `Total a debitar el 31/12/2027 $ 1.340,00`,
  ];
  lineas.forEach((l, i) => page.drawText(l, { x: 50, y: 790 - i * 18, size: 11, font }));
  return Buffer.from(await pdf.save());
}
