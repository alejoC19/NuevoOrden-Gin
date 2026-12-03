"""Concepto y centro de costo: salen de la factura o, si no, de los defaults del proveedor."""
from .flujo import cambios_de_estado
from .semanas import ReglaSemanas, semana_carga, semana_pago


def clasificacion_efectiva(f: dict) -> tuple[str | None, str | None]:
    p = f["proveedores"]
    return (f.get("concepto") or p.get("concepto_default") or None,
            f.get("centro_costo") or p.get("centro_costo_default") or None)


def cambios_de_aprobacion(f: dict, regla: ReglaSemanas, hoy=None) -> dict:
    """PATCH para aprobar: exige clasificación completa y fija las semanas. ValueError si falta algo."""
    concepto, cc = clasificacion_efectiva(f)
    faltan = [n for n, v in (("concepto", concepto), ("centro de costo", cc)) if not v]
    if faltan:
        raise ValueError("Falta completar: " + " y ".join(faltan) + ".")
    cambios = cambios_de_estado(f["estado"], "aprobada")
    cambios.update({
        "concepto": concepto, "centro_costo": cc,
        "semana_carga": f.get("semana_carga") or semana_carga(f, regla),
        "semana_pago": semana_pago(f, regla, f["proveedores"].get("dias_pago") or 0, hoy),
    })
    return cambios
