"""Pantallas del export a Bejerman: exportar, desglose impositivo y códigos de proveedor."""
from datetime import datetime, timezone
from pathlib import Path
from tkinter import filedialog, messagebox, simpledialog

import customtkinter as ctk

from .api import ErrorApi
from .bejerman import cargar_layout, escribir_xls, parsear_desglose, preparar_export
from .codigos import leer_codigos_csv
from .rutas import limpiar_nombre


def exportar(parent, api, alterminar) -> None:
    semana = simpledialog.askstring("Exportar a Bejerman", "Semana de carga a exportar (ej. 2027-W02):", parent=parent)
    if not semana:
        return
    try:
        facturas = api.listar_facturas({"estado": "in.(aprobada,programada)", "semana_carga": f"eq.{semana.strip().upper()}"}, limite=5000)
        codigos = api.listar_codigos_bejerman()
        layout = cargar_layout()
    except (ErrorApi, OSError, ValueError) as e:
        return messagebox.showerror("Compras", str(e))
    ya = [f for f in facturas if f.get("exportada_bejerman")]
    if ya and not messagebox.askyesno("Exportar", f"{len(ya)} factura(s) ya se exportaron antes.\n¿Volver a incluirlas?"):
        facturas = [f for f in facturas if not f.get("exportada_bejerman")]
    if not facturas:
        return messagebox.showinfo("Compras", "No hay facturas aprobadas para exportar en esa semana.")
    carpeta = filedialog.askdirectory(title="Carpeta donde guardar los archivos")
    if not carpeta:
        return
    por_empresa: dict[str, list[dict]] = {}
    for f in facturas:
        por_empresa.setdefault(f["empresas"]["nombre"], []).append(f)
    informe, errores = [], []
    ahora = datetime.now(timezone.utc).isoformat()
    for empresa, lista in por_empresa.items():
        r = preparar_export(lista, codigos, layout)
        errores += [f"{empresa}: {e}" for e in r.errores]
        if not r.filas:
            continue
        destino = escribir_xls(r.filas, layout, Path(carpeta) / f"COMPRAS_{limpiar_nombre(empresa)}_{semana.strip().upper()}.xls")
        try:
            for fid in r.exportadas:
                api.actualizar_factura(fid, {"exportada_bejerman": ahora})
        except ErrorApi as e:
            errores.append(f"El archivo se generó pero no se pudo marcar como exportado: {e}")
        informe.append(f"{destino.name}: {len(r.exportadas)} comprobante(s), {len(r.filas)} fila(s)")
    texto = "\n".join(informe) or "No se generó ningún archivo."
    if errores:
        texto += f"\n\nNo se exportaron {len(errores)}:\n" + "\n".join(errores[:15])
    messagebox.showinfo("Exportar a Bejerman", texto)
    alterminar()


def desglose(parent, api, facturas: list[dict], alterminar) -> None:
    if len(facturas) != 1:
        return messagebox.showinfo("Compras", "Seleccioná UNA factura.")
    f = facturas[0]
    det = f.get("detalle_impositivo") or {}
    fmt = lambda n: f"{n:.2f}".replace(".", ",")
    ali = "; ".join(f"{a['tasa']:g}:{fmt(a['neto'])}:{fmt(a['iva'])}" for a in det.get("alicuotas", []))
    per = "; ".join(f"{p['tipo']}:{fmt(p['importe'])}" for p in det.get("percepciones", []))
    ali = simpledialog.askstring("Desglose de IVA", f"Neto {f['neto']} · IVA {f['iva']}.\nUna alícuota por línea, formato tasa:neto:iva separadas con «;»\nEj.: 21:1000,00:210,00; 10.5:500,00:52,50", initialvalue=ali, parent=parent)
    if ali is None: return
    ng = simpledialog.askstring("No gravado", f"No gravado (otros tributos cargados por el proveedor: {f['otros_tributos']}):", initialvalue=fmt(det["no_gravado"]) if "no_gravado" in det else "", parent=parent)
    if ng is None: return
    per = simpledialog.askstring("Percepciones", f"Percepciones (total {f['percepciones']}). TIPO:importe separadas con «;»\nTipos: IVA, IIBB_CABA, GANANCIAS", initialvalue=per, parent=parent)
    if per is None: return
    try:
        api.actualizar_factura(f["id"], {"detalle_impositivo": parsear_desglose(ali, ng, per)})
    except (ValueError, ErrorApi) as e:
        return messagebox.showerror("Compras", str(e))
    alterminar()


def codigos(parent, api) -> None:
    try:
        empresas = api.listar_empresas()
        proveedores = {p["cuit"]: p["id"] for p in api.listar_proveedores()}
    except ErrorApi as e:
        return messagebox.showerror("Compras", str(e))
    v = ctk.CTkToplevel(parent); v.title("Códigos de proveedor de Bejerman"); v.geometry("520x170"); v.after(200, v.focus)
    ctk.CTkLabel(v, text="Cada empresa tiene su propia base en Bejerman: elegí la empresa y cargá el CSV de su maestro de proveedores (columnas CUIT y código).", wraplength=480, justify="left").pack(padx=12, pady=10)
    cb = ctk.CTkComboBox(v, values=[e["nombre"] for e in empresas], width=260); cb.pack()

    def elegir():
        ruta = filedialog.askopenfilename(filetypes=[("CSV", "*.csv"), ("Todos", "*.*")])
        emp = next((e for e in empresas if e["nombre"] == cb.get()), None)
        if not ruta or not emp: return
        try:
            try: texto = open(ruta, encoding="utf-8-sig").read()
            except UnicodeDecodeError: texto = open(ruta, encoding="latin-1").read()
            por_cuit, errores = leer_codigos_csv(texto)
            conocidos = {proveedores[c]: cod for c, cod in por_cuit.items() if c in proveedores}
            if conocidos: api.guardar_codigos_bejerman(emp["id"], conocidos)
        except (OSError, ErrorApi) as e:
            return messagebox.showerror("Compras", str(e))
        sin = len(por_cuit) - len(conocidos)
        msg = f"Guardados {len(conocidos)} códigos para {emp['nombre']}."
        if sin: msg += f"\n{sin} CUIT del archivo no están cargados como proveedores en el portal."
        if errores: msg += f"\n{len(errores)} líneas con problemas:\n" + "\n".join(errores[:10])
        messagebox.showinfo("Compras", msg)
    ctk.CTkButton(v, text="Elegir CSV…", command=elegir).pack(pady=12)
