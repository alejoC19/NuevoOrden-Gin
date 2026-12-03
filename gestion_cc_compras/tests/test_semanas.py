from datetime import date
import pytest

from compras.semanas import ReglaSemanas, fecha_de_pago, semana_carga, semana_pago
from compras.clasificacion import cambios_de_aprobacion, clasificacion_efectiva


def fac(**kw):
    base = {"id": "1", "estado": "validada", "fecha_emision": "2027-01-04", "fecha_subida": "2027-01-12T15:00:00+00:00", "semana_carga": None,
            "concepto": None, "centro_costo": None,
            "proveedores": {"concepto_default": "Limpieza", "centro_costo_default": "PLAYA", "dias_pago": 0}}
    base.update(kw)
    return base


def test_carga_por_subida_o_emision():
    assert semana_carga(fac(), ReglaSemanas("subida")) == "2027-W02"
    assert semana_carga(fac(), ReglaSemanas("emision")) == "2027-W01"


def test_subida_usa_hora_de_buenos_aires():
    # domingo 10/1/2027 22:30 en Buenos Aires = lunes 11/1 01:30 UTC: sigue siendo la semana 1
    f = fac(fecha_subida="2027-01-11T01:30:00+00:00")
    assert semana_carga(f, ReglaSemanas("subida")) == "2027-W01"


def test_pago_misma_semana_y_con_dias():
    hoy = date(2027, 1, 12)
    assert semana_pago(fac(), ReglaSemanas(), 0, hoy) == "2027-W02"
    assert semana_pago(fac(), ReglaSemanas(pago_modo="dias_condicion"), 30, hoy) == "2027-W07"  # 11/2 es jueves → miércoles 17/2
    assert semana_pago(fac(), ReglaSemanas(pago_modo="dias_condicion"), 0, hoy) == "2027-W02"


def test_pago_nunca_en_semana_pasada():
    assert semana_pago(fac(), ReglaSemanas("emision"), 0, date(2027, 2, 10)) == "2027-W06"


def test_se_paga_los_miercoles():
    r = ReglaSemanas()
    assert fecha_de_pago(fac(), r, 0, date(2027, 1, 12)) == date(2027, 1, 13)  # martes → miércoles de esa semana
    assert fecha_de_pago(fac(), r, 0, date(2027, 1, 13)) == date(2027, 1, 13)  # justo el miércoles
    assert fecha_de_pago(fac(), r, 0, date(2027, 1, 14)) == date(2027, 1, 20)  # jueves → miércoles siguiente
    assert fecha_de_pago(fac(), r, 0, date(2027, 1, 10)) == date(2027, 1, 13)  # domingo anterior a la carga


def test_dia_de_pago_configurable_o_sin_dia_fijo():
    assert fecha_de_pago(fac(), ReglaSemanas(dia_pago=4), 0, date(2027, 1, 12)) == date(2027, 1, 15)
    assert fecha_de_pago(fac(), ReglaSemanas(dia_pago=None), 0, date(2027, 1, 12)) == date(2027, 1, 12)
    with pytest.raises(ValueError):
        ReglaSemanas(dia_pago=7)


def test_borde_de_anio():
    f = fac(fecha_subida="2027-01-01T15:00:00+00:00")
    assert semana_carga(f, ReglaSemanas()) == "2026-W53"


def test_regla_invalida():
    with pytest.raises(ValueError):
        ReglaSemanas("cualquiera")


def test_clasificacion_prioriza_la_factura():
    assert clasificacion_efectiva(fac()) == ("Limpieza", "PLAYA")
    assert clasificacion_efectiva(fac(concepto="Obras", centro_costo="OBRA1")) == ("Obras", "OBRA1")


def test_aprobar_completa_clasificacion_y_semanas():
    c = cambios_de_aprobacion(fac(), ReglaSemanas(), date(2027, 1, 12))
    assert c == {"estado": "aprobada", "motivo_observacion": None, "concepto": "Limpieza", "centro_costo": "PLAYA",
                 "semana_carga": "2027-W02", "semana_pago": "2027-W02"}


def test_no_se_aprueba_sin_clasificar():
    f = fac(proveedores={"concepto_default": None, "centro_costo_default": None, "dias_pago": 0})
    with pytest.raises(ValueError, match="concepto y centro de costo"):
        cambios_de_aprobacion(f, ReglaSemanas())
    f["concepto"] = "Varios"
    with pytest.raises(ValueError, match="centro de costo"):
        cambios_de_aprobacion(f, ReglaSemanas())
