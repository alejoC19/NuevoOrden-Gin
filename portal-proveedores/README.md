# Portal de Proveedores + Módulo Compras

Desde el **1/1/2027**: el proveedor que no sube su factura al portal, no cobra.

```
 Proveedor ──► Portal web (Next.js, Vercel) ──► Supabase (Auth + Postgres + Storage privado)
                                                        ▲
 Compras (vos) ──► gestion_cc_compras (escritorio) ─────┘   PDFs oficiales → disco de la empresa
                         │
                         └─► planilla de carga a Bejerman · propuesta de OP · control contra ARCA
```

| Carpeta | Qué es |
|---|---|
| `supabase/` | Migraciones (esquema, triggers, RLS, bucket, función `registrar_op`), semilla y tests de RLS (pgTAP) |
| `web/` | Portal de proveedores (Next.js App Router + TypeScript + Tailwind) |
| `../gestion_cc_compras/` | Módulo Compras de escritorio (Python + CustomTkinter). Ver su README |
| `maqueta/` | Maqueta HTML de las pantallas (solo referencia) |

## Flujo de una factura
`subida → validada → aprobada → programada → pagada` (o `observada` / `rechazada`). Todo cambio queda en `historial_estados`.

1. El proveedor sube el PDF. El portal lee el QR de ARCA (o el texto del PDF, o se completa a mano) y valida: CUIT emisor = proveedor, CUIT receptor = empresa elegida, no duplicada, total = neto + IVA + tributos (tolerancia configurable), fecha no futura.
2. En **gestion_cc_compras**: *Sincronizar* baja los PDF a `M:\Administracion\Compras\{Empresa}\{AAAA}\{AAAA-Www}\…` (verifica el hash) → clasificar → *Aprobar* (fija semanas) → *Exportar a Bejerman* → *Propuesta de OP* → *Registrar OP de Bejerman* (pasa a `pagada`; el proveedor lo ve) → *Control ARCA*.

## Levantar todo en local
Requisitos: Node 20+, Python 3.11+.

**Portal**
```bash
cd portal-proveedores/web
npm install
cp .env.example .env.local     # completar NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY
npm run dev                    # http://localhost:3000
```
**Base de datos:** aplicar `supabase/migrations/*.sql` en orden (SQL Editor de Supabase o `supabase db push`) y después `supabase/seed.sql` (solo desarrollo).

**Módulo Compras:** ver `../gestion_cc_compras/README.md`.

### Usuarios
- **Back office:** un usuario con `app_metadata = {"rol":"admin"}` (se asigna desde el panel de Supabase o con la service_role; nunca desde la PC de Compras).
- **Proveedores:** se cargan desde el portal (*Proveedores* → importar CSV del maestro de Bejerman → *Importar e invitar*). No hay registro público. Configuración de los mails en `web/docs/invitaciones.md`.

## Tests
| Qué | Comando | Dónde |
|---|---|---|
| Unitarios portal (lector de QR, validaciones, importación CSV, texto del PDF) | `npm test` | `web/` |
| E2E Playwright (login, subir válida, duplicada, CUIT incorrecto, ver estado, aislamiento) | `npm run e2e` | `web/` |
| Unitarios Compras (rutas, semanas, Bejerman, OP, ARCA) | `python -m pytest` | `gestion_cc_compras/` |
| RLS (pgTAP) | `supabase test db` | `supabase/tests/rls.test.sql` |

Los E2E usan usuarios de prueba reales (`prov1@example.com`, `prov2@example.com`) y necesitan `E2E_PASSWORD` (archivo `web/.env.e2e`, ignorado por git, o variable de entorno). Cada corrida sube facturas con números nuevos al azar. Si Chromium está en otra ruta: `PW_CHROMIUM_PATH=/ruta/a/chromium npm run e2e`.

## Compras desde la web (admin)
- **Bandeja de Compras** (`/admin/facturas`): todas las facturas, filtros, Ver PDF, aprobar/observar/rechazar, concepto y centro de costo, Excel simple.
- **Exportar a Bejerman** (`/admin/bejerman`): por empresa; se completa el código de proveedor, el concepto y el desglose (alícuotas, no gravado, percepciones) y se baja la planilla `.xls` con el formato del modelo. Marca las facturas como exportadas. La lógica es un port de `gestion_cc_compras/compras/bejerman.py` (`web/src/lib/bejerman.ts`) y el formato vive en `web/src/lib/bejerman_layout.json` (copia del de escritorio: si cambia uno, cambiar el otro).

## Deploy (Vercel)
1. Proyecto de Vercel con **Root Directory = `portal-proveedores/web`**, framework Next.js.
2. Variables de entorno: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (públicas) y **`SUPABASE_SERVICE_ROLE_KEY`** (solo servidor; únicamente la usa «Importar e invitar»).
3. En Supabase → Authentication → URL Configuration: *Site URL* y *Redirect URLs* = la URL del portal. Plantillas de mail y SMTP propio: `web/docs/invitaciones.md`.
4. Activar *Leaked password protection* (Authentication → Providers → Email).

Proyecto creado en Vercel: `portal-proveedores` (equipo del repo). Cada push a una rama genera un preview; la rama de producción se define en Settings → Git cuando el código llegue a `main`.

## Seguridad
- Bucket `facturas` **privado**, solo PDF ≤ 5 MB, y cada proveedor accede solo a su carpeta.
- RLS en todas las tablas; un proveedor no ve ni crea datos de otro (probado en E2E y pgTAP).
- gestion_cc_compras entra con un usuario `admin`, **nunca con la service_role**; `config.local.json` está en `.gitignore`.

## Pendiente / fase 2
Cálculo de retenciones (Bejerman las calcula al emitir la OP), constatación de CAE con ARCA (`validarCae()` es un stub), lectura de ítems con IA, mails de cambio de estado, y el tipo de comprobante «Liquidación de Servicios Públicos» (tipo 17/18 de ARCA).
