"""Exportaciones a Excel (propuesta de OP y control contra ARCA)."""
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Font

from .arca import Cruce
from .ops import OpPropuesta, importe_firmado


def _hoja(wb, titulo, cabecera, filas, anchos=None):
    ws = wb.create_sheet(titulo)
    ws.append(cabecera)
    for c in ws[1]:
        c.font = Font(bold=True)
    for f in filas:
        ws.append(f)
    for i, a in enumerate(anchos or [], start=1):
        ws.column_dimensions[chr(64 + i)].width = a
    return ws


def exportar_propuesta_op(ops: list[OpPropuesta], destino: Path) -> Path:
    wb = Workbook(); wb.remove(wb.active)
    _hoja(wb, "Resumen", ["Semana de pago", "Empresa", "CUIT", "Proveedor", "Facturas", "Total a pagar", "Observación"],
          [[o.semana_pago, o.empresa, o.cuit, o.proveedor, len(o.facturas), float(o.total), "" if o.pagable else "Total ≤ 0: no se puede pagar"] for o in ops],
          [14, 26, 14, 36, 9, 16, 34])
    detalle = [[o.semana_pago, o.empresa, o.proveedor, o.cuit, f"{f['tipo_cbte']} {f['punto_venta']:04d}-{f['numero']:08d}", f["fecha_emision"],
                f.get("concepto") or "", f.get("centro_costo") or "", float(importe_firmado(f))] for o in ops for f in o.facturas]
    _hoja(wb, "Detalle", ["Semana", "Empresa", "Proveedor", "CUIT", "Comprobante", "Emisión", "Concepto", "Centro de costo", "Importe (NC resta)"], detalle, [10, 24, 34, 14, 20, 12, 18, 18, 18])
    wb.save(destino)
    return destino


def exportar_cruce(c: Cruce, destino: Path) -> Path:
    wb = Workbook(); wb.remove(wb.active)
    _hoja(wb, "En ARCA, no subidas", ["Fecha", "Tipo", "PV", "Número", "CUIT emisor", "Emisor", "Total"],
          [[x.fecha.isoformat(), x.tipo, x.punto_venta, x.numero, x.cuit_emisor, x.emisor, float(x.total)] for x in c.en_arca_sin_portal], [12, 7, 7, 12, 14, 36, 14])
    _hoja(wb, "En portal, no en ARCA", ["Emisión", "Tipo", "PV", "Número", "CUIT", "Proveedor", "Total", "Estado"],
          [[f["fecha_emision"], f["tipo_cbte"], f["punto_venta"], f["numero"], f["proveedores"]["cuit"], f["proveedores"]["razon_social"], float(f["total"]), f["estado"]] for f in c.en_portal_sin_arca],
          [12, 7, 7, 12, 14, 36, 14, 12])
    _hoja(wb, "Importes distintos", ["Tipo", "PV", "Número", "CUIT", "Total ARCA", "Total portal"],
          [[a.tipo, a.punto_venta, a.numero, a.cuit_emisor, float(a.total), float(f["total"])] for a, f in c.importes_distintos], [7, 7, 12, 14, 14, 14])
    wb.save(destino)
    return destino
