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
  - Se fija al aprobar. Nunca se programa en una semana ya pasada: el mínimo es la semana actual.
  - **Valor por defecto provisorio** hasta que la gerencia defina la regla: carga por subida, pago en la misma semana.

## Integrarlo en gestion_cc
Copiar la carpeta `compras/` y, en la pestaña que corresponda: `from compras.ui import crear_modulo_compras; crear_modulo_compras(frame)`.

## Tests
`python -m pytest` (la lógica: rutas, transiciones, sincronización). La pantalla no tiene tests automáticos.
