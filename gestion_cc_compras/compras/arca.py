"""Control contra ARCA: cruza el CSV de «Mis Comprobantes → Recibidos» con las facturas del portal."""
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal

from .csvutil import parsear_csv

# Código de comprobante de ARCA → tipo del portal (las NC/ND pierden la letra, igual que el portal)
TIPOS_ARCA = {1: "A", 2: "ND", 3: "NC", 6: "B", 7: "ND", 8: "NC", 11: "C", 12: "ND", 13: "NC", 51: "M", 52: "ND", 53: "NC", 17: "LSP", 18: "LSP"}


@dataclass
class ComprobanteArca:
    fecha: date
    tipo: str
    punto_venta: int
    numero: int
    cuit_emisor: str
    emisor: str
    total: Decimal

    @property
    def clave(self) -> tuple:
        return (self.cuit_emisor, self.tipo, self.punto_venta, self.numero)


@dataclass
class Cruce:
    en_arca_sin_portal: list[ComprobanteArca] = field(default_factory=list)
    en_portal_sin_arca: list[dict] = field(default_factory=list)
    importes_distintos: list[tuple[ComprobanteArca, dict]] = field(default_factory=list)
    coinciden: int = 0


def _sin_acentos(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", s.lower().strip()) if unicodedata.category(c) != "Mn")


def _numero(s: str) -> Decimal:
    s = s.strip().replace("$", "").replace(" ", "")
    if "," in s and "." in s:
        s = s.replace(".", "").replace(",", ".")
    elif "," in s:
        s = s.replace(",", ".")
    return Decimal(s or "0")


def _fecha(s: str) -> date:
    s = s.strip()[:10]
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            pass
    raise ValueError(f"fecha inválida «{s}»")


def leer_csv_arca(texto: str) -> list[ComprobanteArca]:
    filas = parsear_csv(texto)
    if len(filas) < 2:
        raise ValueError("El archivo está vacío.")
    cab = [_sin_acentos(c) for c in filas[0]]

    def col(*nombres):
        for n in nombres:
            for i, c in enumerate(cab):
                if c == n or c.startswith(n):
                    return i
        raise ValueError(f"No encuentro la columna «{nombres[0]}». ¿Es el CSV de Mis Comprobantes → Recibidos?")

    i_fecha, i_tipo, i_pv = col("fecha"), col("tipo"), col("punto de venta")
    i_nro, i_cuit, i_den = col("numero desde", "numero"), col("nro. doc. emisor", "nro doc emisor"), col("denominacion emisor")
    i_total = col("imp. total", "importe total")
    out = []
    for n, f in enumerate(filas[1:], start=2):
        if not any(c.strip() for c in f):
            continue
        try:
            codigo = int(re.match(r"\s*(\d+)", f[i_tipo]).group(1))  # «1 - Factura A» → 1
            out.append(ComprobanteArca(_fecha(f[i_fecha]), TIPOS_ARCA.get(codigo, f"COD{codigo}"), int(f[i_pv]), int(f[i_nro]),
                                       re.sub(r"\D", "", f[i_cuit]).zfill(11), f[i_den].strip(), _numero(f[i_total])))
        except (AttributeError, ValueError, IndexError) as e:
            raise ValueError(f"Línea {n} del CSV: {e}") from e
    return out


def cruzar(arca: list[ComprobanteArca], portal: list[dict], tolerancia: Decimal = Decimal("1")) -> Cruce:
    """`portal`: facturas de UNA empresa. Se ignoran las rechazadas y las que caen fuera del período del CSV."""
    r = Cruce()
    if not arca:
        return r
    desde, hasta = min(c.fecha for c in arca), max(c.fecha for c in arca)
    por_clave = {(f["proveedores"]["cuit"], f["tipo_cbte"], f["punto_venta"], f["numero"]): f for f in portal if f["estado"] != "rechazada"}
    vistas = set()
    for c in arca:
        f = por_clave.get(c.clave)
        if not f:
            r.en_arca_sin_portal.append(c)
            continue
        vistas.add(c.clave)
        if abs(Decimal(str(f["total"])) - c.total) > tolerancia:
            r.importes_distintos.append((c, f))
        else:
            r.coinciden += 1
    for clave, f in por_clave.items():
        if clave not in vistas and desde <= date.fromisoformat(f["fecha_emision"]) <= hasta:
            r.en_portal_sin_arca.append(f)
    return r
