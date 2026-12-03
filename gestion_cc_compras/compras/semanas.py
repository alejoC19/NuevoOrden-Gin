"""Regla de semanas (PENDIENTE de definir con la gerencia): función aislada y configurable.

Se cambia en config.local.json:
    "regla_semanas": {"carga_por": "subida" | "emision", "pago_modo": "misma_semana" | "dias_condicion"}

- carga_por: la semana de carga sale de la fecha de subida al portal (hora de Buenos Aires) o de la fecha de emisión.
- pago_modo "misma_semana": se paga en la semana de carga.
  "dias_condicion": semana de (fecha de carga + días de pago del proveedor).
- Nunca se programa un pago en una semana ya pasada: el mínimo es la semana actual.
"""
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from .rutas import semana_iso

TZ = ZoneInfo("America/Argentina/Buenos_Aires")
CARGA_POR = ("subida", "emision")
PAGO_MODO = ("misma_semana", "dias_condicion")


@dataclass(frozen=True)
class ReglaSemanas:
    carga_por: str = "subida"
    pago_modo: str = "misma_semana"

    def __post_init__(self):
        if self.carga_por not in CARGA_POR:
            raise ValueError(f"carga_por debe ser uno de {CARGA_POR}")
        if self.pago_modo not in PAGO_MODO:
            raise ValueError(f"pago_modo debe ser uno de {PAGO_MODO}")


def hoy_ar() -> date:
    return datetime.now(TZ).date()


def fecha_de_carga(f: dict, regla: ReglaSemanas) -> date:
    if regla.carga_por == "emision":
        return date.fromisoformat(f["fecha_emision"])
    return datetime.fromisoformat(f["fecha_subida"].replace("Z", "+00:00")).astimezone(TZ).date()


def semana_carga(f: dict, regla: ReglaSemanas) -> str:
    return semana_iso(fecha_de_carga(f, regla))


def semana_pago(f: dict, regla: ReglaSemanas, dias_pago: int = 0, hoy: date | None = None) -> str:
    fecha = fecha_de_carga(f, regla)
    if regla.pago_modo == "dias_condicion":
        fecha += timedelta(days=dias_pago or 0)
    return semana_iso(max(fecha, hoy or hoy_ar()))
