# Portal de proveedores — compras y cuentas a pagar multiempresa

Next.js 15 (App Router) en Vercel + Supabase (Postgres, Auth, Storage). Cuatro empresas, ARS/USD, facturas ARCA con CAE/XML.
Módulos: **Facturas** (portal y mail → revisión → aprobación → OP → pago → exportación contable) y **Pagos habituales** (catálogo recurrente → pagos del mes → matching con facturas).

## Reglas que no se rompen
- Una factura = una empresa. Una OP = un proveedor + una empresa. Una factura no está en dos OP activas. Un pago programado tiene como máximo una factura.
- Postgres es la fuente de verdad. Excel/Bejerman son salidas generadas: nunca se editan a mano.
- Portal y mail entran por **la misma función** `ingestar_factura(jsonb)` (columna `origen`). No hay sistemas paralelos.
- Duplicados por `empresa + proveedor + tipo + PV + número` y por SHA-256. `confianza_ocr < 90` o datos faltantes → `en_revision`.
- `fecha_vencimiento = fecha_emision + proveedores.dias_pago`.
- RLS por empresa (`puede_empresa`, `tiene_rol`). El proveedor solo ve lo suyo. `es_admin()` (JWT) es superadmin heredado.
- Toda transición de estado queda auditada (`historial_estados`, `logs_auditoria`).
- Un matching factura↔pago **siempre** lo confirma una persona (`vincular_factura_pago`).
- Migraciones aditivas y compatibles con producción: la base se comparte con otras apps y con `gestion_cc_compras` (escritorio, Python).

## Estructura
- `web/src/lib`: lógica pura y testeada (`ingesta`, `lectura`, `parse-afip-xml`, `op`, `dashboard`, `pagos-habituales`, `matching`, `inbound-email`, `exportadores`, `reporte-mensual`, `bejerman*`).
- `web/src/app/(portal)/admin/*`: back office (bandeja, revisión, órdenes de pago, dashboard, pagos habituales, correos, reportes, empresas, usuarios).
- `web/src/app/api/*`: rutas. `api/cron/*` se autentica con `CRON_SECRET`; `api/inbound-email` con `INBOUND_EMAIL_SECRET`.
- `remitentes_proveedor`: mails conocidos por proveedor (pista en `/admin/correos`, datos solo en la base).
- `supabase/migrations`: SQL versionado (los nombres aplicados en Supabase difieren de los del repo: hay deriva conocida). `supabase/tests`: pgTAP.

## Variables de entorno (Vercel, solo servidor)
`SUPABASE_SERVICE_ROLE_KEY` (invitar usuarios, correo entrante, adjuntos), `CRON_SECRET`, `INBOUND_EMAIL_SECRET`. Nunca en el repo ni en `gestion_cc`.

## Roles por empresa (`usuarios_empresa`)
`direccion` solo mira · `operador`/`aprobador` operan · `admin` administra. El aprobador aprueba hasta `empresas.monto_aprobacion_admin`; por encima, solo admin.

## Flujo de estados
Factura: `subida | en_revision → validada/observada → aprobada → programada → pagada` (`duplicada`, `huerfana`, `rechazada`). OP: `propuesta → aprobada → programada → pagada | anulada`.

## Comandos
`cd web && npm test` · `npx tsc --noEmit` · `npm run build` · `npm run e2e` (necesita `E2E_PASSWORD`, usa la base real) · `supabase test db` (pgTAP).

## Contable por empresa
`empresas.sistema_contable`: `bejerman` (flujo propio, `COMPRAS_MEDPAGO.XLS`) o `generico`. Para otro sistema: agregar un `Exportador` en `lib/exportadores.ts` y ampliar el check de la columna.

## No hacer
Rediseñar el portal, cambiar el stack, inventar tablas o campos sin avisar, usar Excel como fuente de verdad, matching automático sin confirmación, guardar datos reales (nombres, montos, sueldos) en este repo público.

## Más documentación
`docs/OPERACION.md`: roles, circuito, crons, cierre mensual, auditoría, variables y checklist de puesta en marcha.
