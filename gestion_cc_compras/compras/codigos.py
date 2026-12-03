"""Códigos de proveedor de Bejerman (por empresa), desde el maestro de proveedores exportado a CSV."""
import re

from .csvutil import parsear_csv

_CUIT = ("cuit", "documento", "nro cuit")
_COD = ("codigo", "código", "cod. proveedor", "codigo proveedor", "código proveedor", "codigo proveedor flex")


def leer_codigos_csv(texto: str) -> tuple[dict[str, str], list[str]]:
    """→ ({cuit: código}, errores)"""
    filas = parsear_csv(texto)
    if len(filas) < 2:
        return {}, ["El archivo está vacío."]
    cab = [c.strip().lower() for c in filas[0]]
    try:
        i_cuit = next(i for i, c in enumerate(cab) if c in _CUIT)
        i_cod = next(i for i, c in enumerate(cab) if c in _COD)
    except StopIteration:
        return {}, ["Faltan las columnas «cuit» y «código»."]
    out, errores = {}, []
    for n, f in enumerate(filas[1:], start=2):
        cuit = re.sub(r"\D", "", f[i_cuit] if i_cuit < len(f) else "")
        cod = (f[i_cod] if i_cod < len(f) else "").strip()
        if len(cuit) != 11 or not cod:
            errores.append(f"Línea {n}: CUIT o código inválido.")
        elif cuit in out and out[cuit] != cod:
            errores.append(f"Línea {n}: el CUIT {cuit} aparece con dos códigos distintos.")
        else:
            out[cuit] = cod
    return out, errores
