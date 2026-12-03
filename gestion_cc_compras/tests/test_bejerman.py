import json
from datetime import date
from pathlib import Path
import pytest
import xlrd

from compras.bejerman import ErrorExport, cargar_layout, desglose, escribir_xls, filas_factura, parsear_desglose, preparar_export
from compras.codigos import leer_codigos_csv

LAYOUT = cargar_layout()
CABECERA_MODELO = ["Fecha", "Comprobante", "Letra", "Punto de  Venta.", "Numero", "CondicionPago", "Moneda", "Codigo Proveedor Flex", "Razon Social", "Documento",
                   "TipoItem", "Código", "Producto", "Cant1.", "Cant2.", "Precio Unitario", "IVA Item", "Neto Item", "Total Comprobante", "Fvto", "P.IVA", "Importe",
                   "P.IIBB", "Importe", "P.Gcias", "Importe", "Otros", "Importe", "Cod. Caja"]


def aysa(**kw):
    f = {"id": "f1", "empresa_id": "e1", "proveedor_id": "p1", "tipo_cbte": "A", "letra": "A", "punto_venta": 106, "numero": 12511530,
         "fecha_emision": "2026-11-21", "neto": 221337.33, "iva": 59761.08, "percepciones": 13280.24, "otros_tributos": 3961.94, "total": 298340.59,
         "concepto": "AG", "detalle_impositivo": {"percepciones": [{"tipo": "IVA", "importe": 6640.12}, {"tipo": "IIBB_CABA", "importe": 6640.12}]},
         "empresas": {"nombre": "Taurusmania S.A."}, "proveedores": {"razon_social": "Agua y Saneamientos Argentinos S.A.", "cuit": "30709565075", "dias_pago": 30}}
    f.update(kw)
    return f


def test_la_cabecera_es_la_del_modelo():
    assert [t for t, _ in LAYOUT["columnas"]] == CABECERA_MODELO


def test_factura_de_aysa():
    (fila,) = filas_factura(aysa(), "704", LAYOUT)
    assert fila | {} == fila
    esperado = {"fecha": date(2026, 11, 21), "comprobante": "FC", "letra": "A", "pv": "00106", "numero": "12511530", "condicion_pago": 100, "moneda": 1,
                "cod_proveedor": 704, "documento": 30709565075, "tipo_item": "C", "codigo": "AG", "producto": "Aguas estacionamiento", "cant1": 1, "cant2": 0,
                "precio": 221337.33, "neto_item": 221337.33, "iva_item": 59761.08, "total": 298340.59, "fvto": date(2026, 12, 21),
                "p_iva_cod": "2408", "p_iva_imp": 6640.12, "p_iibb_cod": "DN38", "p_iibb_imp": 6640.12, "p_gcias_cod": "", "p_gcias_imp": 0.0,
                "otros_cod": "NOGR", "otros_imp": 3961.94, "cod_caja": ""}
    assert {k: fila[k] for k in esperado} == esperado


def test_dos_alicuotas_se_cargan_dos_veces_y_las_percepciones_una_sola():
    f = aysa(neto=1500, iva=262.5 + 105 * 0 , otros_tributos=0, percepciones=30, total=1792.5,
             detalle_impositivo={"alicuotas": [{"tasa": 21, "neto": 1000, "iva": 210}, {"tasa": 10.5, "neto": 500, "iva": 52.5}],
                                 "percepciones": [{"tipo": "IIBB_CABA", "importe": 30}]})
    a, b = filas_factura(f, "704", LAYOUT)
    assert (a["neto_item"], a["iva_item"], b["neto_item"], b["iva_item"]) == (1000.0, 210.0, 500.0, 52.5)
    assert a["p_iibb_imp"] == 30.0 and b["p_iibb_imp"] == 0.0 and b["p_iibb_cod"] == ""
    assert a["total"] == b["total"] == 1792.5 and a["numero"] == b["numero"]


def test_nota_de_credito_va_en_negativo_y_con_su_letra():
    f = aysa(tipo_cbte="NC", letra="B", neto=100, iva=21, otros_tributos=0, percepciones=0, total=121, detalle_impositivo=None)
    (fila,) = filas_factura(f, "704", LAYOUT)
    assert (fila["comprobante"], fila["letra"], fila["neto_item"], fila["iva_item"], fila["total"]) == ("NC", "B", -100.0, -21.0, -121.0)


def test_alicuota_inferida_y_factura_c_sin_iva():
    assert desglose(aysa(neto=1000, iva=105, otros_tributos=0, percepciones=0, total=1105, detalle_impositivo=None))[0][0][0] == 10.5
    f = aysa(tipo_cbte="C", letra=None, neto=500, iva=0, otros_tributos=0, percepciones=0, total=500, detalle_impositivo=None)
    assert filas_factura(f, "704", LAYOUT)[0]["letra"] == "C"


@pytest.mark.parametrize("cambios,codigo,mensaje", [
    ({}, None, "código de Bejerman"),
    ({"concepto": None}, "704", "concepto"),
    ({"detalle_impositivo": None}, "704", "desglose de percepciones"),
    ({"iva": 70000, "total": 308579.26}, "704", "alícuota estándar"),
    ({"tipo_cbte": "NC", "letra": None}, "704", "letra"),
    ({"total": 300000}, "704", "suma"),
    ({"detalle_impositivo": {"percepciones": [{"tipo": "GANANCIAS", "importe": 13280.24}]}}, "704", "Ganancias|GANANCIAS"),
    ({"detalle_impositivo": {"percepciones": [{"tipo": "RARA", "importe": 13280.24}]}}, "704", "desconocida"),
])
def test_errores_claros(cambios, codigo, mensaje):
    with pytest.raises(ErrorExport, match=mensaje):
        filas_factura(aysa(**cambios), codigo, LAYOUT)


def test_preparar_export_separa_las_buenas_de_las_malas():
    r = preparar_export([aysa(), aysa(id="f2", numero=2, concepto=None)], {("e1", "p1"): "704"}, LAYOUT)
    assert r.exportadas == ["f1"] and len(r.filas) == 1 and len(r.errores) == 1 and "0106-00000002" in r.errores[0]


def test_xls_generado_se_lee_como_el_modelo(tmp_path):
    r = preparar_export([aysa()], {("e1", "p1"): "704"}, LAYOUT)
    ruta = escribir_xls(r.filas, LAYOUT, tmp_path / "x.xls")
    hoja = xlrd.open_workbook(ruta).sheet_by_index(0)
    assert [hoja.cell_value(0, c) for c in range(hoja.ncols)] == CABECERA_MODELO
    fila = [hoja.cell_value(1, c) for c in range(hoja.ncols)]
    assert xlrd.xldate_as_datetime(fila[0], 0).date() == date(2026, 11, 21) and fila[3] == "00106" and fila[7] == 704.0
    assert fila[11:13] == ["AG", "Aguas estacionamiento"] and fila[18] == 298340.59 and fila[20:28] == ["2408", 6640.12, "DN38", 6640.12, "", 0.0, "NOGR", 3961.94]


def test_parsear_desglose():
    d = parsear_desglose("27:221.337,33:59.761,08; 21:100:21", "3.961,94", "iva:6640,12; IIBB_CABA:6640.12")
    assert d["alicuotas"][0] == {"tasa": 27.0, "neto": 221337.33, "iva": 59761.08} and d["no_gravado"] == 3961.94
    assert d["percepciones"] == [{"tipo": "IVA", "importe": 6640.12}, {"tipo": "IIBB_CABA", "importe": 6640.12}]
    with pytest.raises(ValueError): parsear_desglose("27:100", "", "")
    with pytest.raises(ValueError): parsear_desglose("", "", "")


def test_csv_de_codigos():
    cods, err = leer_codigos_csv("CUIT;Código\n30-70956507-5;000704\n30687104133;12\n123;5\n30687104133;99\n")
    assert cods == {"30709565075": "000704", "30687104133": "12"} and len(err) == 2
