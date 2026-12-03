import hashlib
from datetime import date
from pathlib import Path
import pytest

from compras.rutas import ruta_pdf, semana_iso, limpiar_nombre
from compras.flujo import cambios_de_estado, puede_pasar
from compras.sync import sincronizar
from compras.config import cargar_config


def test_ruta_pdf():  # Windows no admite carpetas que terminan en punto
    p = ruta_pdf(Path("M:/Compras"), "Taurusmania S.A.", "2027-W02", "30111111118", "A", 3, 1234)
    assert p.parts[-4:] == ("Taurusmania S.A", "2027", "2027-W02", "30111111118_A_0003-00001234.pdf")


def test_nombre_de_carpeta_valido_en_windows():
    assert limpiar_nombre('Foo/Bar: "X"?.') == "Foo_Bar_ _X__"


def test_semana_iso_borde_de_anio():
    assert semana_iso(date(2027, 1, 1)) == "2026-W53"   # el 1/1/2027 todavía es semana 53 de 2026
    assert semana_iso(date(2027, 1, 4)) == "2027-W01"


def test_transiciones():
    assert puede_pasar("subida", "aprobada") and puede_pasar("observada", "rechazada")
    assert not puede_pasar("aprobada", "subida") and not puede_pasar("pagada", "aprobada")
    with pytest.raises(ValueError, match="motivo"):
        cambios_de_estado("subida", "observada", "  ")
    assert cambios_de_estado("validada", "observada", "Falta OC") == {"estado": "observada", "motivo_observacion": "Falta OC"}
    assert cambios_de_estado("subida", "aprobada")["motivo_observacion"] is None
    with pytest.raises(ValueError, match="No se puede"):
        cambios_de_estado("pagada", "aprobada")


class ApiFalsa:
    def __init__(self, facturas, pdfs):
        self.facturas, self.pdfs, self.parches = facturas, pdfs, []

    def listar_facturas(self, filtros=None, limite=1000):
        return self.facturas

    def descargar_pdf(self, path):
        return self.pdfs[path]

    def actualizar_factura(self, fid, cambios):
        self.parches.append((fid, cambios))
        return {}


def factura(i, contenido, estado="subida", hash_ok=True):
    return {"id": f"id{i}", "tipo_cbte": "A", "punto_venta": 3, "numero": i, "estado": estado,
            "pdf_path": f"p/{i}.pdf", "hash_pdf": hashlib.sha256(contenido).hexdigest() if hash_ok else "x" * 64,
            "fecha_subida": "2027-01-05T12:00:00+00:00", "semana_carga": None,
            "empresas": {"nombre": "Borders"}, "proveedores": {"razon_social": "Limpieza SRL", "cuit": "30111111118"}}


def test_sincronizar_guarda_pdf_y_marca_factura(tmp_path):
    api = ApiFalsa([factura(1, b"%PDF-uno")], {"p/1.pdf": b"%PDF-uno"})
    r = sincronizar(api, tmp_path)
    destino = tmp_path / "Borders" / "2027" / "2027-W01" / "30111111118_A_0003-00000001.pdf"
    assert r.descargadas == 1 and not r.errores and destino.read_bytes() == b"%PDF-uno"
    assert api.parches == [("id1", {"descargada_local": True, "ruta_local": str(destino), "semana_carga": "2027-W01", "estado": "validada"})]


def test_hash_distinto_no_guarda_y_no_frena_las_demas(tmp_path):
    api = ApiFalsa([factura(2, b"%PDF-dos"), factura(1, b"%PDF-uno", hash_ok=False)], {"p/1.pdf": b"%PDF-uno", "p/2.pdf": b"%PDF-dos"})
    r = sincronizar(api, tmp_path)
    assert r.descargadas == 1 and len(r.errores) == 1 and "hash" in r.errores[0]
    assert [p[0] for p in api.parches] == ["id2"]


def test_sincronizar_completa_clasificacion_desde_defaults(tmp_path):
    f = factura(1, b"%PDF-x"); f["proveedores"].update(concepto_default="Limpieza", centro_costo_default="PLAYA")
    api = ApiFalsa([f], {"p/1.pdf": b"%PDF-x"})
    sincronizar(api, tmp_path)
    assert api.parches[0][1]["concepto"] == "Limpieza" and api.parches[0][1]["centro_costo"] == "PLAYA"


def test_no_cambia_estado_si_no_es_subida(tmp_path):
    api = ApiFalsa([factura(1, b"%PDF-a", estado="observada")], {"p/1.pdf": b"%PDF-a"})
    sincronizar(api, tmp_path)
    assert "estado" not in api.parches[0][1]


def test_archivo_distinto_con_mismo_nombre_va_como_v2(tmp_path):
    f1 = factura(1, b"%PDF-viejo")
    sincronizar(ApiFalsa([f1], {"p/1.pdf": b"%PDF-viejo"}), tmp_path)
    sincronizar(ApiFalsa([factura(1, b"%PDF-nuevo")], {"p/1.pdf": b"%PDF-nuevo"}), tmp_path)
    nombres = sorted(p.name for p in tmp_path.rglob("*.pdf"))
    assert nombres == ["30111111118_A_0003-00000001.pdf", "30111111118_A_0003-00000001_v2.pdf"]


def test_config_rechaza_service_role(tmp_path):
    ruta = tmp_path / "c.json"
    ruta.write_text('{"supabase_url":"u","supabase_anon_key":"k","email":"e","ruta_base_pdfs":"x","service_role":"s"}')
    with pytest.raises(ValueError, match="service_role"):
        cargar_config(ruta)
    ruta.write_text('{"supabase_url":"u","supabase_anon_key":"k","email":"e"}')
    with pytest.raises(ValueError, match="ruta_base_pdfs"):
        cargar_config(ruta)


def test_config_acepta_dia_de_pago_por_nombre(tmp_path):
    ruta = tmp_path / "c.json"
    ruta.write_text('{"supabase_url":"u","supabase_anon_key":"k","email":"e","ruta_base_pdfs":"x","regla_semanas":{"dia_pago":"Miércoles"}}', encoding="utf-8")
    assert cargar_config(ruta).regla.dia_pago == 2
