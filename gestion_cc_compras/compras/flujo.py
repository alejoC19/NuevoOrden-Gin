"""Transiciones de estado que puede hacer el back office desde la bandeja."""

TRANSICIONES = {
    "subida": {"aprobada", "observada", "rechazada"},
    "validada": {"aprobada", "observada", "rechazada"},
    "observada": {"aprobada", "rechazada"},
    "en_revision": {"aprobada", "observada", "rechazada"},
    "duplicada": {"rechazada"},
}
REQUIERE_MOTIVO = {"observada", "rechazada"}


def puede_pasar(actual: str, nuevo: str) -> bool:
    return nuevo in TRANSICIONES.get(actual, set())


def cambios_de_estado(actual: str, nuevo: str, motivo: str | None = None) -> dict:
    """Devuelve el PATCH a aplicar o levanta ValueError con un mensaje para mostrar."""
    if not puede_pasar(actual, nuevo):
        raise ValueError(f"No se puede pasar de «{actual}» a «{nuevo}».")
    motivo = (motivo or "").strip()
    if nuevo in REQUIERE_MOTIVO and not motivo:
        raise ValueError("Tenés que escribir el motivo.")
    # El trigger de la base registra el cambio en historial_estados (usa motivo_observacion como comentario)
    return {"estado": nuevo, "motivo_observacion": motivo or None}
