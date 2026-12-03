"""Export a Bejerman: planilla de carga de compras (una fila por alícuota de IVA de cada comprobante).

El formato (columnas, códigos, valores fijos) vive en bejerman_layout.json. Reglas:
- Un comprobante con dos alícuotas de IVA se carga dos veces, una por cada porcentaje.
- Las percepciones y el no gravado van una sola vez (en la primera fila del comprobante).
- Las notas de crédito van con importes negativos.
- Si falta un dato para Bejerman, la factura NO se exporta y se informa el motivo.
"""
import json
from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import Decimal as D
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
TASAS = [D("0"), D("2.5"), D("5"), D("10.5"), D("21"), D("27")]
LETRAS = ("A", "B", "C", "M")
TOLERANCIA = D("1.00")


class ErrorExport(ValueError):
    pass


def cargar_layout(ruta: Path | None = None) -> dict:
    return json.loads((ruta or RAIZ / "bejerman_layout.json").read_text(encoding="utf-8"))


def _d(x) -> D:
    return D(str(x if x is not None else 0))


def desglose(f: dict, tol: D = TOLERANCIA):
    """→ (alícuotas [(tasa, neto, iva)], no_gravado, percepciones [(tipo, importe)]). ErrorExport si falta algo."""
    det = f.get("detalle_impositivo") or {}
    if det.get("alicuotas"):
        alic = [(_d(a["tasa"]), _d(a["neto"]), _d(a["iva"])) for a in det["alicuotas"]]
    else:
        neto, iva = _d(f["neto"]), _d(f["iva"])
        tasa = next((t for t in TASAS if abs(neto * t / 100 - iva) <= tol), None)
        if tasa is None:
            raise ErrorExport("el IVA no coincide con una alícuota estándar (21, 10,5, 27…): cargá el desglose por alícuota")
        alic = [(tasa, neto, iva)]
    no_grav = _d(det["no_gravado"]) if "no_gravado" in det else _d(f.get("otros_tributos"))
    if det.get("percepciones"):
        perc = [(p["tipo"], _d(p["importe"])) for p in det["percepciones"]]
    elif _d(f.get("percepciones")) != 0:
        raise ErrorExport("falta el desglose de percepciones (IVA / IIBB CABA / Ganancias)")
    else:
        perc = []
    suma = sum(a[1] + a[2] for a in alic) + no_grav + sum(p[1] for p in perc)
    if abs(suma - _d(f["total"])) > tol:
        raise ErrorExport(f"el desglose suma {suma:.2f} y el total es {_d(f['total']):.2f}")
    return alic, no_grav, perc


def filas_factura(f: dict, codigo_proveedor: str | None, layout: dict) -> list[dict]:
    """Filas (campo → valor) de un comprobante. ErrorExport si no se puede exportar."""
    if not codigo_proveedor:
        raise ErrorExport(f"falta el código de Bejerman de «{f['proveedores']['razon_social']}» en {f['empresas']['nombre']}")
    if not f.get("concepto"):
        raise ErrorExport("falta el concepto (código de Bejerman)")
    tipo = f["tipo_cbte"]
    letra = f.get("letra") or (tipo if tipo in LETRAS else None)
    if not letra:
        raise ErrorExport("falta la letra del comprobante")
    alic, no_grav, perc = desglose(f)

    signo = D(-1) if tipo == "NC" else D(1)
    fijos, cfg_perc = layout["valores_fijos"], layout["percepciones"]
    emision = date.fromisoformat(f["fecha_emision"])
    base = {
        "fecha": emision, "comprobante": layout["comprobantes"][tipo], "letra": letra,
        "pv": f"{f['punto_venta']:05d}", "numero": f"{f['numero']:08d}",
        "condicion_pago": fijos["condicion_pago"], "moneda": fijos["moneda"],
        "cod_proveedor": int(codigo_proveedor) if str(codigo_proveedor).isdigit() else codigo_proveedor,
        "razon_social": f["proveedores"]["razon_social"], "documento": int(f["proveedores"]["cuit"]),
        "tipo_item": fijos["tipo_item"], "codigo": f["concepto"], "producto": layout["conceptos"].get(f["concepto"], f["concepto"]),
        "cant1": 1, "cant2": 0, "total": float(signo * _d(f["total"])),
        "fvto": emision + timedelta(days=int(f["proveedores"].get("dias_pago") or 0)), "cod_caja": "",
        **{k: ("" if k.endswith("_cod") else 0.0) for k in ("p_iva_cod", "p_iva_imp", "p_iibb_cod", "p_iibb_imp", "p_gcias_cod", "p_gcias_imp", "otros_cod", "otros_imp")},
    }
    filas = []
    for i, (_tasa, neto, iva) in enumerate(alic):
        fila = dict(base, precio=float(signo * neto), neto_item=float(signo * neto), iva_item=float(signo * iva))
        if i == 0:
            for tipo_p, importe in perc:
                c = cfg_perc.get(tipo_p)
                if not c:
                    raise ErrorExport(f"percepción desconocida «{tipo_p}»")
                if not c["codigo"]:
                    raise ErrorExport(f"falta el código de Bejerman de la percepción {tipo_p} en bejerman_layout.json")
                if fila[c["columna"] + "_cod"]:
                    raise ErrorExport(f"hay más de una percepción {tipo_p} (la planilla admite una por tipo)")
                fila[c["columna"] + "_cod"], fila[c["columna"] + "_imp"] = c["codigo"], float(signo * importe)
            if no_grav:
                fila["otros_cod"], fila["otros_imp"] = fijos["no_gravado_codigo"], float(signo * no_grav)
        filas.append(fila)
    return filas


@dataclass
class ResultadoExport:
    filas: list[dict] = field(default_factory=list)
    exportadas: list[str] = field(default_factory=list)      # ids de factura
    errores: list[str] = field(default_factory=list)


def preparar_export(facturas: list[dict], codigos: dict[tuple[str, str], str], layout: dict) -> ResultadoExport:
    """`codigos`: (empresa_id, proveedor_id) → código de Bejerman. Las que fallan se informan y no se exportan."""
    r = ResultadoExport()
    for f in sorted(facturas, key=lambda x: (x["fecha_emision"], x["punto_venta"], x["numero"])):
        try:
            r.filas += filas_factura(f, codigos.get((f["empresa_id"], f["proveedor_id"])), layout)
            r.exportadas.append(f["id"])
        except ErrorExport as e:
            r.errores.append(f"{f['tipo_cbte']} {f['punto_venta']:04d}-{f['numero']:08d} ({f['proveedores']['razon_social']}): {e}")
    return r


def escribir_xls(filas: list[dict], layout: dict, destino: Path) -> Path:
    import xlwt
    wb = xlwt.Workbook(); ws = wb.add_sheet("Sheet1")
    estilo_fecha = xlwt.easyxf(num_format_str="DD/MM/YYYY")
    for c, (titulo, _) in enumerate(layout["columnas"]):
        ws.write(0, c, titulo)
    for r, fila in enumerate(filas, start=1):
        for c, (_, campo) in enumerate(layout["columnas"]):
            v = fila[campo]
            if isinstance(v, date): ws.write(r, c, v, estilo_fecha)
            elif v != "": ws.write(r, c, v)
    wb.save(str(destino))
    return destino


def parsear_desglose(alicuotas: str, no_gravado: str, percepciones: str) -> dict:
    """Texto de la pantalla → detalle_impositivo.  alicuotas: «27:221337,33:59761,08; 21:…»  percepciones: «IVA:6640,12; IIBB_CABA:6640,12»"""
    num = lambda s: float(D(s.strip().replace(".", "").replace(",", ".") if "," in s else s.strip()))
    out: dict = {"alicuotas": [], "percepciones": []}
    for parte in filter(None, (p.strip() for p in alicuotas.split(";"))):
        t = parte.split(":")
        if len(t) != 3: raise ValueError(f"Alícuota mal escrita: «{parte}» (usá tasa:neto:iva)")
        out["alicuotas"].append({"tasa": num(t[0]), "neto": num(t[1]), "iva": num(t[2])})
    if not out["alicuotas"]: raise ValueError("Cargá al menos una alícuota (aunque sea 0).")
    if no_gravado.strip(): out["no_gravado"] = num(no_gravado)
    for parte in filter(None, (p.strip() for p in percepciones.split(";"))):
        t = parte.split(":")
        if len(t) != 2: raise ValueError(f"Percepción mal escrita: «{parte}» (usá TIPO:importe)")
        out["percepciones"].append({"tipo": t[0].strip().upper(), "importe": num(t[1])})
    return out
