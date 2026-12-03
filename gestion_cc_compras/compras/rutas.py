"""Dónde se guarda cada PDF: {base}\\{Empresa}\\{AAAA}\\{AAAA-Www}\\{CUIT}_{Tipo}_{PV}-{Nro}.pdf"""
import re
from datetime import date
from pathlib import Path

_INVALIDOS = re.compile(r'[<>:"/\\|?*\x00-\x1f]')


def limpiar_nombre(texto: str) -> str:
    """Nombre de carpeta válido en Windows."""
    return _INVALIDOS.sub("_", texto).strip().rstrip(".") or "_"


def semana_iso(d: date) -> str:
    anio, semana, _ = d.isocalendar()
    return f"{anio}-W{semana:02d}"


def ruta_pdf(base: Path, empresa: str, semana: str, cuit: str, tipo: str, pv: int, nro: int) -> Path:
    anio = semana.split("-W")[0]
    return Path(base) / limpiar_nombre(empresa) / anio / semana / f"{cuit}_{tipo}_{pv:04d}-{nro:08d}.pdf"
