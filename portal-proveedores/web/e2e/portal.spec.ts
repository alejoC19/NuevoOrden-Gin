import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { CUIT_TAURUSMANIA, PASSWORD, USUARIOS, alerta, crearPdfConQr, crearPdfLiquidacion, login, numeroNuevo, subirFactura } from "./helpers";

const ID = (n: number) => `0003-${String(n).padStart(8, "0")}`;

test.beforeAll(() => {
  if (!PASSWORD) throw new Error("Falta E2E_PASSWORD (archivo .env.e2e o variable de entorno).");
});

test.describe("Login", () => {
  test("rechaza una contraseña incorrecta", async ({ page }) => {
    await login(page, USUARIOS.prov1.email, "incorrecta-123", false);
    await expect(alerta(page)).toHaveText("Email o contraseña incorrectos.");
    await expect(page).toHaveURL(/\/login/);
  });

  test("entra con credenciales válidas y puede salir", async ({ page }) => {
    await login(page, USUARIOS.prov1.email);
    await expect(page.getByRole("heading", { name: "Mis facturas" })).toBeVisible();
    await expect(page.getByText("Limpieza Total S.R.L.")).toBeVisible();
    await page.getByRole("button", { name: "Salir" }).click();
    await expect(page).toHaveURL(/\/login/);
  });

  test("sin sesión, las pantallas del portal redirigen al login", async ({ page }) => {
    await page.goto("/facturas");
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe("Subir factura", () => {
  test("una factura válida se sube y aparece en «Mis facturas» como subida", async ({ page }) => {
    const numero = numeroNuevo();
    await login(page, USUARIOS.prov1.email);
    await subirFactura(page, await crearPdfConQr({ cuitEmisor: USUARIOS.prov1.cuit, numero }));
    await expect(page.getByLabel("Número", { exact: true })).toHaveValue(String(numero)); // precargado desde el QR
    await page.getByRole("button", { name: "Confirmar y enviar" }).click();
    await expect(page).toHaveURL(/\/facturas/);
    const fila = page.getByRole("row").filter({ hasText: ID(numero) });
    await expect(fila).toContainText("Taurusmania");
    await expect(fila.getByTestId("estado")).toHaveText("subida");
  });

  test("una liquidación sin QR se lee por texto y guarda las percepciones por tipo", async ({ page }) => {
    const numero = numeroNuevo();
    await login(page, USUARIOS.prov1.email);
    await page.goto("/subir");
    await page.getByLabel("Empresa a la que facturás").selectOption({ label: "Taurusmania S.A." });
    await page.getByLabel(/Factura en PDF/).setInputFiles({ name: "liquidacion.pdf", mimeType: "application/pdf", buffer: await crearPdfLiquidacion({ cuitEmisor: USUARIOS.prov1.cuit, numero }) });
    await expect(page.getByText("completamos con el texto del PDF")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByLabel("Neto", { exact: true })).toHaveValue("1000");
    await expect(page.getByLabel("IVA", { exact: true })).toHaveValue("270");
    await expect(page.getByLabel("Percepciones")).toHaveValue("60");
    await expect(page.getByLabel("Total", { exact: true })).toHaveValue("1340");
    await page.getByRole("button", { name: "Confirmar y enviar" }).click();
    await expect(page.getByRole("row").filter({ hasText: ID(numero) })).toBeVisible();

    const c = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
    await c.auth.signInWithPassword({ email: USUARIOS.prov1.email, password: PASSWORD });
    const { data } = await c.from("facturas").select("percepciones_proveedor").eq("numero", numero).single();
    expect(data?.percepciones_proveedor).toEqual([{ tipo: "IVA", importe: 30 }, { tipo: "IIBB_CABA", importe: 30 }]);
  });

  test("una factura duplicada se rechaza (mismo número y mismo PDF)", async ({ page }) => {
    const numero = numeroNuevo();
    await login(page, USUARIOS.prov1.email);
    const pdf = await crearPdfConQr({ cuitEmisor: USUARIOS.prov1.cuit, numero });
    await subirFactura(page, pdf);
    await page.getByRole("button", { name: "Confirmar y enviar" }).click();
    await expect(page).toHaveURL(/\/facturas/);

    await subirFactura(page, pdf); // el mismo archivo
    await page.getByRole("button", { name: "Confirmar y enviar" }).click();
    await expect(alerta(page)).toContainText("Ya subiste este mismo PDF");

    await subirFactura(page, await crearPdfConQr({ cuitEmisor: USUARIOS.prov1.cuit, numero, relleno: "otro archivo" })); // mismo comprobante, otro PDF
    await page.getByRole("button", { name: "Confirmar y enviar" }).click();
    await expect(alerta(page)).toContainText("ya fue cargada");
  });

  test("una factura con CUIT emisor ajeno se rechaza", async ({ page }) => {
    await login(page, USUARIOS.prov1.email);
    await subirFactura(page, await crearPdfConQr({ cuitEmisor: USUARIOS.prov2.cuit, numero: numeroNuevo() }));
    await page.getByRole("button", { name: "Confirmar y enviar" }).click();
    await expect(alerta(page)).toContainText("CUIT emisor");
    await expect(page).toHaveURL(/\/subir/);
  });

  test("una factura a otra empresa distinta de la elegida se rechaza (CUIT receptor)", async ({ page }) => {
    await login(page, USUARIOS.prov1.email);
    await subirFactura(page, await crearPdfConQr({ cuitEmisor: USUARIOS.prov1.cuit, numero: numeroNuevo() }), "f.pdf", "Borders");
    await page.getByRole("button", { name: "Confirmar y enviar" }).click();
    await expect(alerta(page)).toContainText("CUIT receptor");
  });

  test("un total que no cierra con neto + IVA se rechaza", async ({ page }) => {
    await login(page, USUARIOS.prov1.email);
    await subirFactura(page, await crearPdfConQr({ cuitEmisor: USUARIOS.prov1.cuit, numero: numeroNuevo() }));
    await page.getByLabel("IVA", { exact: true }).fill("100");
    await page.getByRole("button", { name: "Confirmar y enviar" }).click();
    await expect(alerta(page)).toContainText("no coincide con neto");
  });

  test("un archivo que no es PDF se rechaza en pantalla", async ({ page }) => {
    await login(page, USUARIOS.prov1.email);
    await page.goto("/subir");
    await page.getByLabel(/Factura en PDF/).setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: Buffer.from("no soy un pdf") });
    await expect(alerta(page)).toContainText("Solo se aceptan archivos PDF");
  });
});

test.describe("Ver estado y filtros", () => {
  test("filtra por estado y empresa", async ({ page }) => {
    await login(page, USUARIOS.prov1.email);
    await page.getByLabel("Filtros").getByRole("combobox").nth(1).selectOption("pagada");
    await page.getByRole("button", { name: "Filtrar" }).click();
    await expect(page.getByTestId("estado").first().or(page.getByText("Todavía no hay facturas."))).toBeVisible();
    for (const e of await page.getByTestId("estado").allTextContents()) expect(e).toBe("pagada");
  });
});

test.describe("Aislamiento entre proveedores (RLS)", () => {
  const sb = async (email: string) => {
    const c = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
    const { error } = await c.auth.signInWithPassword({ email, password: PASSWORD });
    expect(error).toBeNull();
    return c;
  };

  test("«Ver PDF» abre el PDF propio y un proveedor ajeno no puede abrirlo", async ({ page, browser }) => {
    const numero = numeroNuevo();
    await login(page, USUARIOS.prov1.email);
    await subirFactura(page, await crearPdfConQr({ cuitEmisor: USUARIOS.prov1.cuit, numero }));
    await page.getByRole("button", { name: "Confirmar y enviar" }).click();
    const fila = page.getByRole("row").filter({ hasText: ID(numero) });
    const href = await fila.getByRole("link", { name: "Ver PDF" }).getAttribute("href");
    const propio = await page.request.get(href!);
    expect(propio.status()).toBe(200);
    expect(propio.headers()["content-type"]).toContain("pdf");
    expect((await propio.body()).subarray(0, 5).toString()).toBe("%PDF-");

    const otro = await (await browser.newContext()).newPage();
    await login(otro, USUARIOS.prov2.email);
    expect((await otro.request.get(href!)).status()).toBe(404);
  });

  test("un proveedor no accede a la bandeja de Compras ni a sus acciones", async ({ page }) => {
    await login(page, USUARIOS.prov1.email);
    await page.goto("/admin/facturas");
    await expect(page).toHaveURL(/\/facturas$/); // lo devuelve a «Mis facturas»
    await expect(page.getByRole("link", { name: "Bandeja de Compras" })).toHaveCount(0);
    expect((await page.request.get("/api/admin/facturas/export")).status()).toBe(403);
    const r = await page.request.patch("/api/admin/facturas/00000000-0000-0000-0000-000000000000", { data: { estado: "aprobada" } });
    expect(r.status()).toBe(403);
    // Exportación a Bejerman: tampoco
    await page.goto("/admin/bejerman");
    await expect(page).toHaveURL(/\/facturas$/);
    expect((await page.request.post("/api/admin/bejerman", { data: { empresa_id: "x" } })).status()).toBe(403);
    expect((await page.request.put("/api/admin/bejerman/codigo", { data: { empresa_id: "x", proveedor_id: "y", codigo: "1" } })).status()).toBe(403);
  });

  test("un proveedor no ve en pantalla las facturas de otro", async ({ page, browser }) => {
    const numero = numeroNuevo();
    await login(page, USUARIOS.prov1.email);
    await subirFactura(page, await crearPdfConQr({ cuitEmisor: USUARIOS.prov1.cuit, numero }));
    await page.getByRole("button", { name: "Confirmar y enviar" }).click();
    await expect(page.getByRole("row").filter({ hasText: ID(numero) })).toBeVisible();

    const otro = await (await browser.newContext()).newPage();
    await login(otro, USUARIOS.prov2.email);
    await expect(otro.getByRole("heading", { name: "Mis facturas" })).toBeVisible();
    await expect(otro.getByRole("row").filter({ hasText: ID(numero) })).toHaveCount(0);
    await expect(otro.getByText("Seguridad Norte S.A.")).toBeVisible();
  });

  test("a nivel base de datos: no lee, no inserta a nombre de otro y no cambia estados", async () => {
    const p1 = await sb(USUARIOS.prov1.email);
    const p2 = await sb(USUARIOS.prov2.email);
    const mias = await p1.from("facturas").select("id, proveedor_id");
    expect(mias.error).toBeNull();
    const ajenas = await p2.from("facturas").select("id, proveedor_id");
    const idsP1 = new Set((mias.data ?? []).map((f) => f.id));
    for (const f of ajenas.data ?? []) expect(idsP1.has(f.id)).toBe(false);
    expect((await p2.from("proveedores").select("cuit")).data).toEqual([{ cuit: USUARIOS.prov2.cuit }]);

    const emp = (await p1.from("empresas").select("id").eq("cuit", CUIT_TAURUSMANIA).single()).data!;
    const prov2 = (await p2.from("proveedores").select("id").single()).data!;
    const ajena = await p1.from("facturas").insert({ proveedor_id: prov2.id, empresa_id: emp.id, tipo_cbte: "A", letra: "A", punto_venta: 9, numero: numeroNuevo(), fecha_emision: "2026-01-01", total: 1, pdf_path: "x", hash_pdf: `h${numeroNuevo()}` });
    expect(ajena.error).not.toBeNull(); // RLS: no puede crear facturas de otro proveedor

    if (mias.data?.length) { // no puede auto-aprobarse una factura
      const cambio = await p1.from("facturas").update({ estado: "aprobada" }).eq("id", mias.data[0].id).select();
      expect(cambio.data ?? []).toHaveLength(0);
    }
    expect((await p1.from("historial_estados").select("id")).error).toBeNull();
    expect((await p1.from("proveedor_codigos_bejerman").select("*")).data ?? []).toHaveLength(0); // tablas de back office: vacías para proveedores
    expect((await p1.from("ordenes_pago").select("id")).data ?? []).toHaveLength(0);
  });

  test("sin sesión no se lee nada", async () => {
    const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
    expect((await anon.from("facturas").select("id")).data ?? []).toHaveLength(0);
    expect((await anon.from("proveedores").select("id")).data ?? []).toHaveLength(0);
  });
});
