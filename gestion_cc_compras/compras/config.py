"""Configuración local. Se lee de config.local.json (fuera del repo, ver .gitignore).

NO usar la service_role acá: la carpeta está en una unidad de red compartida.
La contraseña es opcional en el archivo; si falta, la pantalla la pide al ingresar.
"""
import json
from dataclasses import dataclass
from pathlib import Path

from .semanas import ReglaSemanas

DIAS = {"lunes": 0, "martes": 1, "miercoles": 2, "miércoles": 2, "jueves": 3, "viernes": 4, "sabado": 5, "sábado": 5, "domingo": 6}

RAIZ = Path(__file__).resolve().parent.parent


@dataclass
class Config:
    supabase_url: str
    supabase_anon_key: str
    email: str
    ruta_base_pdfs: Path
    password: str | None = None
    regla: ReglaSemanas = ReglaSemanas()


def cargar_config(ruta: Path | None = None) -> Config:
    ruta = ruta or RAIZ / "config.local.json"
    if not ruta.exists():
        raise FileNotFoundError(f"Falta {ruta.name}. Copiá config.example.json a config.local.json y completalo.")
    d = json.loads(ruta.read_text(encoding="utf-8"))
    if "service_role" in json.dumps(d).lower():
        raise ValueError("No uses la service_role en esta PC: usá el usuario de back office (rol admin).")
    for k in ("supabase_url", "supabase_anon_key", "email", "ruta_base_pdfs"):
        if not d.get(k):
            raise ValueError(f"Falta '{k}' en {ruta.name}.")
    return Config(d["supabase_url"].rstrip("/"), d["supabase_anon_key"], d["email"], Path(d["ruta_base_pdfs"]), d.get("password"),
                  _regla(d.get("regla_semanas", {})))


def _regla(d: dict) -> ReglaSemanas:
    d = dict(d)
    if isinstance(d.get("dia_pago"), str):
        d["dia_pago"] = DIAS[d["dia_pago"].strip().lower()]
    return ReglaSemanas(**d)
