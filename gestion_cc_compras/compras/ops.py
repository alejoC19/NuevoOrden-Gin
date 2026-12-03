"""Propuesta de órdenes de pago: facturas aprobadas agrupadas por empresa, semana de pago y proveedor.

Las notas de crédito restan. Las retenciones (Ganancias, IIBB CABA) NO se calculan: quedan para la fase 2.
"""
from dataclasses import dataclass, field
from decimal import Decimal

ESTADOS_PAGABLES = ("aprobada", "programada")


def importe_firmado(f: dict) -> Decimal:
    t = Decimal(str(f["total"]))
    return -t if f["tipo_cbte"] == "NC" else t


@dataclass
class OpPropuesta:
    empresa_id: str
    empresa: str
    proveedor_id: str
    proveedor: str
    cuit: str
    semana_pago: str
    facturas: list[dict] = field(default_factory=list)

    @property
    def total(self) -> Decimal:
        return sum((importe_firmado(f) for f in self.facturas), Decimal("0"))

    @property
    def pagable(self) -> bool:
        return self.total > 0


def proponer_ops(facturas: list[dict], semana_pago: str | None = None) -> list[OpPropuesta]:
    grupos: dict[tuple, OpPropuesta] = {}
    for f in facturas:
        if f["estado"] not in ESTADOS_PAGABLES or not f.get("semana_pago"):
            continue
        if semana_pago and f["semana_pago"] != semana_pago:
            continue
        clave = (f["empresa_id"], f["semana_pago"], f["proveedor_id"])
        if clave not in grupos:
            p = f["proveedores"]
            grupos[clave] = OpPropuesta(f["empresa_id"], f["empresas"]["nombre"], f["proveedor_id"], p["razon_social"], p["cuit"], f["semana_pago"])
        grupos[clave].facturas.append(f)
    return sorted(grupos.values(), key=lambda o: (o.semana_pago, o.empresa, o.proveedor))
