from datetime import date
from decimal import Decimal
import pytest
from openpyxl import load_workbook

from compras.arca import cruzar, leer_csv_arca
from compras.excel import exportar_cruce, exportar_propuesta_op
from compras.ops import proponer_ops


def fac(i, total, tipo="A", estado="aprobada", semana="2027-W02", prov="p1", emp="e1", fecha="2027-01-05"):
    return {"id": f"f{i}", "tipo_cbte": tipo, "punto_venta": 3, "numero": i, "total": total, "estado": estado, "semana_pago": semana,
            "empresa_id": emp, "proveedor_id": prov, "fecha_emision": fecha, "concepto": "Limpieza", "centro_costo": "PLAYA",
            "empresas": {"nombre": "Borders" if emp == "e1" else "Taurus"}, "proveedores": {"razon_social": f"Prov {prov}", "cuit": "30111111118" if prov == "p1" else "30222222229"}}


def test_agrupa_por_empresa_semana_y_proveedor_y_resta_nc():
    ops = proponer_ops([fac(1, 1000), fac(2, 200, tipo="NC"), fac(3, 500, prov="p2"), fac(4, 90, emp="e2"), fac(5, 70, semana="2027-W03"),
                        fac(6, 10, estado="subida"), fac(7, 10, estado="pagada")])
    resumen = [(o.semana_pago, o.empresa, o.proveedor, o.total) for o in ops]
    assert resumen == [("2027-W02", "Borders", "Prov p1", Decimal("800")), ("2027-W02", "Borders", "Prov p2", Decimal("500")),
                       ("2027-W02", "Taurus", "Prov p1", Decimal("90")), ("2027-W03", "Borders", "Prov p1", Decimal("70"))]
    assert len(proponer_ops([fac(1, 1000)], "2027-W09")) == 0


def test_op_con_total_no_positivo_no_es_pagable():
    assert not proponer_ops([fac(1, 100), fac(2, 300, tipo="NC")])[0].pagable


def test_excel_de_propuesta(tmp_path):
    ruta = exportar_propuesta_op(proponer_ops([fac(1, 1000), fac(2, 200, tipo="NC")]), tmp_path / "op.xlsx")
    wb = load_workbook(ruta)
    assert wb.sheetnames == ["Resumen", "Detalle"]
    assert [c.value for c in wb["Resumen"][2]][:6] == ["2027-W02", "Borders", "30111111118", "Prov p1", 2, 800.0]
    assert [r[8].value for r in wb["Detalle"].iter_rows(min_row=2)] == [1000.0, -200.0]


CSV = """Fecha de Emisión;Tipo;Punto de Venta;Número Desde;Número Hasta;Cód. Autorización;Tipo Doc. Emisor;Nro. Doc. Emisor;Denominación Emisor;Tipo Cambio;Moneda;Imp. Neto Gravado;Imp. Total
2027-01-05;1 - Factura A;3;1;1;71234567890123;80;30111111118;LIMPIEZA TOTAL SRL;1;$;1000,00;1.210,00
2027-01-06;1 - Factura A;3;2;2;71234567890124;80;30111111118;LIMPIEZA TOTAL SRL;1;$;100,00;121,00
2027-01-07;3 - Nota de Crédito A;3;9;9;71234567890125;80;30222222229;SEGURIDAD NORTE SA;1;$;50,00;60,50
"""


def test_lee_csv_de_arca():
    c = leer_csv_arca("﻿" + CSV)
    assert [(x.tipo, x.punto_venta, x.numero, x.cuit_emisor, x.total) for x in c] == [
        ("A", 3, 1, "30111111118", Decimal("1210.00")), ("A", 3, 2, "30111111118", Decimal("121.00")), ("NC", 3, 9, "30222222229", Decimal("60.50"))]
    assert c[0].fecha == date(2027, 1, 5)


def test_csv_de_arca_con_formato_distinto():
    csv = "Fecha,Tipo,Punto de Venta,Número Desde,Nro. Doc. Emisor,Denominación Emisor,Imp. Total\n05/01/2027,6 - Factura B,1,10,30-11111111-8,X,\"1234.50\"\n"
    assert leer_csv_arca(csv)[0].total == Decimal("1234.50")


def test_csv_que_no_es_de_arca():
    with pytest.raises(ValueError, match="Mis Comprobantes"):
        leer_csv_arca("a;b\n1;2\n")


def test_cruce_en_los_dos_sentidos(tmp_path):
    arca = leer_csv_arca(CSV)
    portal = [fac(1, 1210), fac(2, 999),                      # 1 coincide, 2 con otro importe
              fac(50, 10, fecha="2027-01-06"),                 # está en portal, no en ARCA (dentro del período)
              fac(51, 10, fecha="2026-11-01"),                 # fuera del período del CSV: se ignora
              fac(52, 10, estado="rechazada", fecha="2027-01-06")]  # rechazada: se ignora
    c = cruzar(arca, portal)
    assert c.coinciden == 1
    assert [x.numero for x in c.en_arca_sin_portal] == [9]
    assert [f["numero"] for f in c.en_portal_sin_arca] == [50]
    assert [a.numero for a, _ in c.importes_distintos] == [2]
    ws = load_workbook(exportar_cruce(c, tmp_path / "c.xlsx"))
    assert ws.sheetnames == ["En ARCA, no subidas", "En portal, no en ARCA", "Importes distintos"]
