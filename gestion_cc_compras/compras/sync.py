"""Sincronización: trae las facturas nuevas y guarda los PDF en el disco de la empresa."""
import hashlib
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

from .rutas import ruta_pdf, semana_iso


@dataclass
class ResultadoSync:
    descargadas: int = 0
    errores: list[str] = field(default_factory=list)


def _semana_provisoria(f: dict) -> str:
    # PROVISORIO: hasta la etapa 5 (regla de semanas configurable) se usa la semana ISO de la subida.
    return f.get("semana_carga") or semana_iso(datetime.fromisoformat(f["fecha_subida"].replace("Z", "+00:00")).date())


def sincronizar(api, base: Path, progreso=lambda msg: None) -> ResultadoSync:
    res = ResultadoSync()
    pendientes = api.listar_facturas({"descargada_local": "eq.false", "estado": "neq.rechazada"})
    for f in reversed(pendientes):  # las más viejas primero
        etiqueta = f"{f['tipo_cbte']} {f['punto_venta']:04d}-{f['numero']:08d} ({f['proveedores']['razon_social']})"
        try:
            contenido = api.descargar_pdf(f["pdf_path"])
            if hashlib.sha256(contenido).hexdigest() != f["hash_pdf"]:
                raise ValueError("el PDF descargado no coincide con el hash registrado")
            semana = _semana_provisoria(f)
            destino = ruta_pdf(base, f["empresas"]["nombre"], semana, f["proveedores"]["cuit"], f["tipo_cbte"], f["punto_venta"], f["numero"])
            destino = _destino_libre(destino, contenido)
            destino.parent.mkdir(parents=True, exist_ok=True)
            destino.write_bytes(contenido)
            cambios = {"descargada_local": True, "ruta_local": str(destino), "semana_carga": semana}
            if f["estado"] == "subida":
                cambios["estado"] = "validada"  # descargada y con hash verificado
            api.actualizar_factura(f["id"], cambios)
            res.descargadas += 1
            progreso(f"✔ {etiqueta}")
        except Exception as e:  # una factura con problemas no frena a las demás
            res.errores.append(f"{etiqueta}: {e}")
            progreso(f"✖ {etiqueta}: {e}")
    return res


def _destino_libre(destino: Path, contenido: bytes) -> Path:
    """Si ya existe un archivo distinto con el mismo nombre (re-subida corregida), guarda como _v2, _v3…"""
    n = 1
    candidato = destino
    while candidato.exists():
        if hashlib.sha256(candidato.read_bytes()).digest() == hashlib.sha256(contenido).digest():
            return candidato
        n += 1
        candidato = destino.with_name(f"{destino.stem}_v{n}{destino.suffix}")
    return candidato
