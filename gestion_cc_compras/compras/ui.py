"""Pantalla «Compras» (CustomTkinter). Se puede incrustar en gestion_cc como una pestaña:

    from compras.ui import crear_modulo_compras
    crear_modulo_compras(frame_de_la_pestana)
"""
import os
import queue
import subprocess
import sys
import threading
from tkinter import messagebox, simpledialog, ttk

import customtkinter as ctk

from .api import ApiCompras, ErrorApi
from .config import cargar_config
from .flujo import REQUIERE_MOTIVO, cambios_de_estado
from .sync import sincronizar

COLUMNAS = [("proveedor", "Proveedor", 190), ("empresa", "Empresa", 130), ("cbte", "Comprobante", 130), ("fecha", "Emisión", 85),
            ("total", "Total", 100), ("estado", "Estado", 85), ("semana", "Semana", 80), ("concepto", "Concepto", 120),
            ("cc", "Centro de costo", 120), ("local", "En disco", 60)]
COLORES = {"subida": "#6b7280", "validada": "#2563eb", "observada": "#d97706", "rechazada": "#dc2626",
           "aprobada": "#059669", "programada": "#0d9488", "pagada": "#065f46"}
TODOS = "Todos"


def _plata(n) -> str:
    return f"{float(n):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")


class BandejaCompras(ctk.CTkFrame):
    def __init__(self, parent, api: ApiCompras, ruta_base):
        super().__init__(parent)
        self.api, self.ruta_base = api, ruta_base
        self.facturas: dict[str, dict] = {}
        self.cola: queue.Queue = queue.Queue()
        self._armar()
        self.after(150, self._procesar_cola)
        self.recargar()

    # -- armado -------------------------------------------------------------
    def _armar(self):
        barra = ctk.CTkFrame(self)
        barra.pack(fill="x", padx=8, pady=(8, 4))
        self.cb_empresa = ctk.CTkComboBox(barra, values=[TODOS], width=170, command=lambda _: self.filtrar())
        self.cb_estado = ctk.CTkComboBox(barra, values=[TODOS, *COLORES], width=120, command=lambda _: self.filtrar())
        self.en_semana = ctk.CTkEntry(barra, placeholder_text="Semana 2027-W02", width=130)
        self.en_prov = ctk.CTkEntry(barra, placeholder_text="Proveedor / CUIT", width=170)
        for w in (self.cb_empresa, self.cb_estado, self.en_semana, self.en_prov):
            w.pack(side="left", padx=4)
        self.cb_empresa.set(TODOS); self.cb_estado.set(TODOS)
        self.en_semana.bind("<Return>", lambda _: self.filtrar()); self.en_prov.bind("<Return>", lambda _: self.filtrar())
        ctk.CTkButton(barra, text="Filtrar", width=70, command=self.filtrar).pack(side="left", padx=4)

        acc = ctk.CTkFrame(self)
        acc.pack(fill="x", padx=8, pady=4)
        self.btn_sync = ctk.CTkButton(acc, text="Sincronizar", width=110, command=self.sincronizar)
        self.btn_sync.pack(side="left", padx=4)
        ctk.CTkButton(acc, text="Aprobar", width=90, fg_color="#059669", command=lambda: self.cambiar("aprobada")).pack(side="left", padx=4)
        ctk.CTkButton(acc, text="Observar…", width=90, fg_color="#d97706", command=lambda: self.cambiar("observada")).pack(side="left", padx=4)
        ctk.CTkButton(acc, text="Rechazar…", width=90, fg_color="#dc2626", command=lambda: self.cambiar("rechazada")).pack(side="left", padx=4)
        ctk.CTkButton(acc, text="Abrir PDF", width=90, command=self.abrir_pdf).pack(side="left", padx=4)
        ctk.CTkButton(acc, text="Actualizar", width=90, command=self.recargar).pack(side="left", padx=4)

        marco = ctk.CTkFrame(self)
        marco.pack(fill="both", expand=True, padx=8, pady=4)
        self.tabla = ttk.Treeview(marco, columns=[c[0] for c in COLUMNAS], show="headings", selectmode="extended")
        for clave, titulo, ancho in COLUMNAS:
            self.tabla.heading(clave, text=titulo); self.tabla.column(clave, width=ancho, anchor="e" if clave == "total" else "w")
        for estado, color in COLORES.items():
            self.tabla.tag_configure(estado, foreground=color)
        sb = ttk.Scrollbar(marco, orient="vertical", command=self.tabla.yview)
        self.tabla.configure(yscrollcommand=sb.set)
        self.tabla.pack(side="left", fill="both", expand=True); sb.pack(side="right", fill="y")
        self.tabla.bind("<Double-1>", lambda _: self.abrir_pdf())

        self.estado_txt = ctk.CTkLabel(self, text="", anchor="w")
        self.estado_txt.pack(fill="x", padx=10, pady=(0, 6))

    # -- datos --------------------------------------------------------------
    def recargar(self):
        try:
            lista = self.api.listar_facturas()
        except ErrorApi as e:
            return messagebox.showerror("Compras", str(e))
        self.facturas = {f["id"]: f for f in lista}
        empresas = sorted({f["empresas"]["nombre"] for f in lista})
        self.cb_empresa.configure(values=[TODOS, *empresas])
        self.filtrar()

    def filtrar(self):
        emp, est = self.cb_empresa.get(), self.cb_estado.get()
        sem, prov = self.en_semana.get().strip().upper(), self.en_prov.get().strip().lower()
        self.tabla.delete(*self.tabla.get_children())
        n = 0
        for f in self.facturas.values():
            p = f["proveedores"]
            if emp != TODOS and f["empresas"]["nombre"] != emp: continue
            if est != TODOS and f["estado"] != est: continue
            if sem and sem not in ((f.get("semana_carga") or "") + " " + (f.get("semana_pago") or "")): continue
            if prov and prov not in (p["razon_social"].lower() + " " + p["cuit"]): continue
            concepto = f.get("concepto") or p.get("concepto_default") or "⚠ completar"
            cc = f.get("centro_costo") or p.get("centro_costo_default") or "⚠ completar"
            self.tabla.insert("", "end", iid=f["id"], tags=(f["estado"],), values=(
                p["razon_social"], f["empresas"]["nombre"], f"{f['tipo_cbte']} {f['punto_venta']:04d}-{f['numero']:08d}",
                f["fecha_emision"], _plata(f["total"]), f["estado"], f.get("semana_carga") or "", concepto, cc,
                "✔" if f["descargada_local"] else ""))
            n += 1
        self.estado_txt.configure(text=f"{n} facturas mostradas de {len(self.facturas)}")

    # -- acciones -----------------------------------------------------------
    def _seleccion(self) -> list[dict]:
        return [self.facturas[i] for i in self.tabla.selection()]

    def cambiar(self, nuevo: str):
        sel = self._seleccion()
        if not sel:
            return messagebox.showinfo("Compras", "Seleccioná una o más facturas.")
        motivo = None
        if nuevo in REQUIERE_MOTIVO:
            motivo = simpledialog.askstring("Compras", f"Motivo ({'lo ve el proveedor' if nuevo == 'observada' else 'queda registrado'}):", parent=self)
            if motivo is None: return
        elif not messagebox.askyesno("Compras", f"¿Aprobar {len(sel)} factura(s)?"):
            return
        fallas = []
        for f in sel:
            try:
                self.api.actualizar_factura(f["id"], cambios_de_estado(f["estado"], nuevo, motivo))
            except (ValueError, ErrorApi) as e:
                fallas.append(f"{f['tipo_cbte']} {f['punto_venta']:04d}-{f['numero']:08d}: {e}")
        if fallas:
            messagebox.showwarning("Compras", "No se pudieron cambiar:\n\n" + "\n".join(fallas[:15]))
        self.recargar()

    def abrir_pdf(self):
        sel = self._seleccion()
        if not sel: return
        ruta = sel[0].get("ruta_local")
        if not ruta or not os.path.exists(ruta):
            return messagebox.showinfo("Compras", "Ese PDF todavía no está en el disco. Sincronizá primero.")
        if sys.platform.startswith("win"): os.startfile(ruta)  # type: ignore[attr-defined]
        else: subprocess.Popen(["open" if sys.platform == "darwin" else "xdg-open", ruta])

    def sincronizar(self):
        self.btn_sync.configure(state="disabled", text="Sincronizando…")
        def trabajo():
            try:
                r = sincronizar(self.api, self.ruta_base, lambda m: self.cola.put(("msg", m)))
                self.cola.put(("fin", r))
            except Exception as e:
                self.cola.put(("error", str(e)))
        threading.Thread(target=trabajo, daemon=True).start()

    def _procesar_cola(self):
        try:
            while True:
                tipo, dato = self.cola.get_nowait()
                if tipo == "msg":
                    self.estado_txt.configure(text=dato)
                else:
                    self.btn_sync.configure(state="normal", text="Sincronizar")
                    if tipo == "error": messagebox.showerror("Compras", dato)
                    else:
                        msg = f"Se guardaron {dato.descargadas} PDF."
                        if dato.errores: msg += f"\n\n{len(dato.errores)} con problemas:\n" + "\n".join(dato.errores[:15])
                        messagebox.showinfo("Sincronización", msg)
                    self.recargar()
        except queue.Empty:
            pass
        self.after(150, self._procesar_cola)


def crear_modulo_compras(parent, config=None) -> BandejaCompras:
    """Inicia sesión con el usuario de back office y arma la bandeja dentro de `parent`."""
    cfg = config or cargar_config()
    api = ApiCompras(cfg.supabase_url, cfg.supabase_anon_key)
    password = cfg.password or simpledialog.askstring("Compras", f"Contraseña de {cfg.email}:", show="*", parent=parent)
    if not password:
        raise SystemExit("Sin contraseña no se puede ingresar.")
    api.login(cfg.email, password)
    frame = BandejaCompras(parent, api, cfg.ruta_base_pdfs)
    frame.pack(fill="both", expand=True)
    return frame
