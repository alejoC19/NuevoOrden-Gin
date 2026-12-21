# Operación del portal — guía para el equipo

## Roles (por empresa)
| Rol | Puede |
|---|---|
| direccion | Ver todo (dashboard, alertas, auditoría, reportes). No modifica nada. |
| operador | Cargar y revisar facturas, armar OP, registrar pagos, pagos habituales, correos. |
| aprobador | Lo del operador + aprobar facturas y OP hasta el tope de la empresa. |
| admin | Todo, incluido empresas, usuarios, topes, cierre y reapertura de mes. |
| proveedor | Solo sube y ve sus propias facturas. |

## Circuito de una factura
1. Entra por el portal (el proveedor) o por mail (casilla de la empresa). Ambos pasan por `ingestar_factura`.
2. Estado inicial: `subida`, o `en_revision` si la confianza es < 90, faltan datos o hay posible duplicado. Un duplicado exacto queda como `duplicada`.
3. Compras revisa (`/admin/revision/[id]`) y aprueba. Por encima del tope de la empresa aprueba un admin.
4. Se arma una orden de pago (un proveedor + una empresa) → aprobar → programar → registrar pagos. Con el pago total, la factura pasa a `pagada`.
5. La factura se exporta al sistema contable de la empresa (Bejerman o planilla genérica).

## Pagos habituales
Catálogo en `/admin/pagos-habituales/catalogo`. El día 1 de cada mes un cron genera los pagos del mes (también "Generar mes"). En `/admin/pagos-habituales/matching` se sugieren facturas para cada pago; **cada vínculo lo confirma una persona**.

## Tareas automáticas (Vercel Cron, ver `web/vercel.json`)
- Día 1, 9:00 UTC: genera los pagos habituales del mes.
- Diario, 11:00 UTC (8:00 Argentina): regenera alertas de vencimiento (vencidas, 7, 15 y 30 días) en `/admin/alertas`.
Ambas se autentican con `CRON_SECRET`. Si la variable falta, responden 401 y no hacen nada.

## Cierre mensual
`/admin/cierres`. Un admin cierra un mes ya terminado; no se puede si quedan facturas del mes sin aprobar o en revisión. Un mes cerrado no admite facturas nuevas con emisión en ese mes (el mail queda en la bandeja de correos con el motivo). Reabrir también lo hace un admin y queda auditado.

## Auditoría
`/admin/auditoria` (admin y dirección). Registra cambios de estado de facturas, OP y pagos programados, pagos, vínculos factura↔pago, cierres/reaperturas y cambios en empresas, usuarios y pagos habituales (valor anterior y nuevo).

## Variables de entorno (Vercel)
| Variable | Para qué |
|---|---|
| NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY | Cliente |
| SUPABASE_SERVICE_ROLE_KEY | Invitar usuarios, mail entrante, adjuntos de correos (solo servidor) |
| CRON_SECRET | Autenticar los crons |
| INBOUND_EMAIL_SECRET | Autenticar el webhook de correo entrante |

## Correo entrante (paso a paso)
1. Elegir un proveedor de correo entrante (recomendado: Postmark, "Inbound").
2. Por cada empresa, crear una casilla (ej. `facturas@…`) y cargarla en `/admin/empresas` (campo email de ingreso).
3. En Gmail / Google Workspace: Configuración → Reenvío → agregar la dirección que da el proveedor de correo entrante (o una regla que reenvíe los mails con adjuntos).
4. En Vercel, cargar `INBOUND_EMAIL_SECRET` (valor largo y aleatorio) como variable sensible y redeployar.
5. En el proveedor, configurar el webhook a `https://<dominio>/api/inbound-email?secret=<el mismo valor>`. Adjuntos de hasta 3 MB; lo más grande queda pendiente en `/admin/correos`.
6. Los mails que no se pueden ingresar quedan en `/admin/correos` con el motivo. Si el remitente está en `remitentes_proveedor`, el motivo agrega "Remitente conocido: …".

`remitentes_proveedor` (mail → proveedor, `confirmado` sí/no) es solo una pista para quien revisa: la factura se identifica por el CUIT. Los datos viven en la base, no en el repo; se administran como admin.

## Puesta en marcha (checklist)
1. Cargar las 4 variables de arriba en Vercel.
2. Confirmar CUIT de las 4 empresas y la casilla de mail de cada una (`/admin/empresas`).
3. Invitar a los usuarios y asignar rol por empresa (`/admin/usuarios`).
4. Confirmar la empresa de cada pago habitual y revisar los marcados con ⚠ (`/admin/pagos-habituales/catalogo`).
5. Apuntar el proveedor de correo entrante a `/api/inbound-email?secret=…`.
6. Probar en el preview: subir una factura, aprobar, armar OP, registrar pago, generar el mes, generar el Excel.
7. Mergear a la rama de producción solo después del paso 6.
8. Correr `npm test`, `npm run e2e` (con `E2E_PASSWORD`) y `supabase test db`.

## Pendientes conocidos
- Proveedor de OCR para PDFs escaneados (hoy quedan en revisión manual).
- Muestra real de XML de ARCA para ajustar el parser (hoy probado con ejemplos armados a mano).
- Sistema contable de las otras tres empresas (hoy planilla genérica).
- Envío de alertas por mail (hoy se ven en pantalla).
- Los nombres de las migraciones aplicadas en Supabase difieren de los archivos del repo.
