# gestion_cc · módulo Compras (autónomo)

Back office de escritorio del Portal de Proveedores. Se usa solo (`python main.py`) o como pestaña dentro de gestion_cc.

## Instalar y configurar
```
pip install -r requirements.txt
copy config.example.json config.local.json    # completar; config.local.json no se commitea
python main.py
```
- Se conecta con **tu usuario de back office (rol admin)**. Nunca uses la service_role en esta PC.
- `ruta_base_pdfs`: carpeta donde se guardan los PDF (ej. `M:\Administracion\Compras`).
- La contraseña es opcional en el archivo; si no está, la pantalla la pide.

## Qué hace (etapa 4)
- **Sincronizar:** baja los PDF nuevos, verifica el hash y los guarda en `{base}\{Empresa}\{AAAA}\{AAAA-Www}\{CUIT}_{Tipo}_{PV}-{Nro}.pdf`. La factura pasa de `subida` a `validada` y queda `descargada_local = true`. Si ya hay un archivo distinto con ese nombre (re-subida corregida) guarda `_v2`, `_v3`…
- **Bandeja:** filtros por empresa, estado, semana y proveedor. Aprobar (varias a la vez), Observar y Rechazar (piden motivo; el proveedor ve el de «observada»). Doble clic abre el PDF.
- Concepto y centro de costo se muestran desde los defaults del proveedor (⚠ si faltan). Se guardan en la etapa 5.
- **Clasificación (etapa 5):** al sincronizar se completan solos concepto y centro de costo desde los defaults del proveedor. «Clasificar…» los edita a mano (y puede guardarlos como default); «Proveedores…» es la tabla de mapeo proveedor → concepto / centro de costo / días de pago. **No se puede aprobar** una factura sin clasificar.
- **Semanas (etapa 5):** regla configurable en `config.local.json` → `regla_semanas` (código en `compras/semanas.py`, con tests):
  - `carga_por`: `"subida"` (fecha de subida, hora de Buenos Aires) o `"emision"`.
  - `pago_modo`: `"misma_semana"` o `"dias_condicion"` (carga + días de pago del proveedor).
  - `dia_pago`: día fijo de pago (por defecto `"miercoles"`). El pago es el primer miércoles igual o posterior a la fecha calculada; si hoy ya pasó el miércoles, va al siguiente.
  - Se fija al aprobar. Nunca se programa un pago en el pasado.
  - **Valor por defecto provisorio** hasta que la gerencia defina la regla: carga por subida, pago en la misma semana.

## Pagos y control (etapa 7)
- **Propuesta de OP…:** por empresa y semana de pago, agrupa las facturas aprobadas por proveedor (las notas de crédito restan). Exporta a Excel (resumen + detalle). «Marcar programadas» pasa las facturas a `programada`.
- **Registrar OP de Bejerman…:** elegís una fila (empresa + proveedor), cargás el N.º de OP y la fecha de pago, y las facturas pasan a `pagada`; el proveedor lo ve en el portal. Es atómico (función `registrar_op` de la base): o se registra todo o nada. No permite pagar dos veces ni mezclar empresas o proveedores.
- **Retenciones:** NO se calculan (fase 2). El total mostrado es bruto.
- **Control ARCA…:** elegís la empresa y cargás el CSV de «Mis Comprobantes → Recibidos» de su CUIT. Lista las facturas en ARCA que no se subieron al portal, las del portal que no están en ARCA (solo dentro del período del CSV) y las de importe distinto. Exporta a Excel.

## Export a Bejerman (etapa 6)
Genera la planilla de carga de compras de Bejerman (formato del modelo `COMPRAS_MEDPAGO.XLS`, archivo `.xls`) por empresa y semana de carga.
- **Formato:** `bejerman_layout.json` (columnas, valores fijos, códigos de comprobante, de percepciones y descripciones de conceptos). Se edita ahí, sin tocar código.
- **Una fila por alícuota de IVA:** un comprobante con dos alícuotas se carga dos veces. Las percepciones y el no gravado van una sola vez. Las NC van en negativo.
- **Códigos de proveedor:** son por empresa (cada una tiene su base en Bejerman). «Códigos de Bejerman…» los carga desde el CSV del maestro de proveedores.
- **Desglose impositivo…:** si el IVA no coincide con una alícuota estándar, o hay percepciones, hay que indicar el desglose (alícuotas, no gravado y percepciones por tipo: `IVA`, `IIBB_CABA`, `GANANCIAS`).
- Las facturas que no se pueden exportar se informan con el motivo y no se incluyen. Las exportadas se marcan para no repetirlas por error.
- El concepto de cada factura es el **código de Bejerman** (ej. `AG`).

## Integrarlo en gestion_cc
Copiar la carpeta `compras/` y, en la pestaña que corresponda: `from compras.ui import crear_modulo_compras; crear_modulo_compras(frame)`.

## Tests
`python -m pytest` (la lógica: rutas, transiciones, sincronización). La pantalla no tiene tests automáticos.
