"""Ventanas de pagos: propuesta de OP / registro de OP de Bejerman y control contra ARCA."""
from datetime import date
from decimal import Decimal
from tkinter import filedialog, messagebox, simpledialog, ttk

import customtkinter as ctk

from .api import ApiCompras, ErrorApi
from .arca import cruzar, leer_csv_arca
from .excel import exportar_cruce, exportar_propuesta_op
from .ops import ESTADOS_PAGABLES, proponer_ops

TODAS = "Todas"


def _plata(n) -> str:
    return f"{Decimal(n):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")


def _tabla(padre, columnas):
    t = ttk.Treeview(padre, columns=[c[0] for c in columnas], show="headings", selectmode="extended")
    for clave, titulo, ancho in columnas:
        t.heading(clave, text=titulo); t.column(clave, width=ancho, anchor="e" if "total" in clave else "w")
    return t


class PropuestaOp(ctk.CTkToplevel):
    def __init__(self, parent, api: ApiCompras, alcambiar):
        super().__init__(parent)
        self.api, self.alcambiar, self.ops = api, alcambiar, {}
        self.title("Propuesta de órdenes de pago"); self.geometry("1000x520")
        barra = ctk.CTkFrame(self); barra.pack(fill="x", padx=8, pady=8)
        ctk.CTkLabel(barra, text="Semana de pago:").pack(side="left", padx=4)
        self.cb = ctk.CTkComboBox(barra, values=[TODAS], width=130, command=lambda _: self.mostrar()); self.cb.set(TODAS); self.cb.pack(side="left")
        ctk.CTkButton(barra, text="Exportar a Excel", width=130, command=self.exportar).pack(side="left", padx=8)
        ctk.CTkButton(barra, text="Marcar programadas", width=150, command=self.programar).pack(side="left", padx=4)
        ctk.CTkButton(barra, text="Registrar OP de Bejerman…", width=190, fg_color="#059669", command=self.registrar).pack(side="left", padx=4)
        self.t = _tabla(self, [("semana", "Semana", 80), ("empresa", "Empresa", 170), ("proveedor", "Proveedor", 260), ("cuit", "CUIT", 100),
                               ("n", "Facturas", 60), ("total", "Total a pagar", 120), ("obs", "Observación", 180)])
        self.t.pack(fill="both", expand=True, padx=8, pady=4)
        self.info = ctk.CTkLabel(self, text="Sin retenciones: se calculan en Bejerman al emitir la OP (fase 2).", anchor="w"); self.info.pack(fill="x", padx=10, pady=6)
        self.cargar()

    def cargar(self):
        try:
            self.facturas = self.api.listar_facturas({"estado": f"in.({','.join(ESTADOS_PAGABLES)})"}, limite=5000)
        except ErrorApi as e:
            return messagebox.showerror("Compras", str(e))
        semanas = sorted({f["semana_pago"] for f in self.facturas if f.get("semana_pago")})
        self.cb.configure(values=[TODAS, *semanas]); self.mostrar()

    def _filtradas(self):
        s = self.cb.get()
        return proponer_ops(self.facturas, None if s == TODAS else s)

    def mostrar(self):
        self.t.delete(*self.t.get_children()); self.ops = {}
        for i, o in enumerate(self._filtradas()):
            self.ops[str(i)] = o
            self.t.insert("", "end", iid=str(i), values=(o.semana_pago, o.empresa, o.proveedor, o.cuit, len(o.facturas), _plata(o.total), "" if o.pagable else "⚠ total ≤ 0"))

    def _elegidas(self):
        return [self.ops[i] for i in self.t.selection()] or list(self.ops.values())

    def exportar(self):
        ops = self._elegidas()
        if not ops: return messagebox.showinfo("Compras", "No hay facturas aprobadas para proponer.")
        ruta = filedialog.asksaveasfilename(defaultextension=".xlsx", initialfile=f"propuesta_op_{date.today():%Y%m%d}.xlsx", filetypes=[("Excel", "*.xlsx")])
        if ruta:
            exportar_propuesta_op(ops, ruta); messagebox.showinfo("Compras", f"Guardado en\n{ruta}")

    def programar(self):
        fs = [f for o in self._elegidas() for f in o.facturas if f["estado"] == "aprobada"]
        if not fs or not messagebox.askyesno("Compras", f"¿Marcar {len(fs)} factura(s) como programadas?"): return
        try:
            for f in fs: self.api.actualizar_factura(f["id"], {"estado": "programada"})
        except ErrorApi as e:
            messagebox.showerror("Compras", str(e))
        self.cargar(); self.alcambiar()

    def registrar(self):
        sel = [self.ops[i] for i in self.t.selection()]
        if len(sel) != 1: return messagebox.showinfo("Compras", "Seleccioná UNA fila: una OP de Bejerman es por empresa y proveedor.")
        o = sel[0]
        if not o.pagable: return messagebox.showwarning("Compras", "El total no es positivo: revisá las notas de crédito.")
        nro = simpledialog.askstring("OP de Bejerman", f"N.º de OP de Bejerman\n{o.empresa} · {o.proveedor} · {_plata(o.total)}", parent=self)
        if not nro: return
        fecha = simpledialog.askstring("OP de Bejerman", "Fecha de pago (AAAA-MM-DD):", initialvalue=date.today().isoformat(), parent=self)
        if not fecha: return
        try:
            date.fromisoformat(fecha)
            self.api.registrar_op(o.empresa_id, o.proveedor_id, o.semana_pago, nro.strip(), fecha, [f["id"] for f in o.facturas])
        except (ValueError, ErrorApi) as e:
            return messagebox.showerror("Compras", f"No se pudo registrar la OP:\n{e}")
        messagebox.showinfo("Compras", f"OP {nro} registrada: {len(o.facturas)} factura(s) pagadas. El proveedor ya lo ve en el portal.")
        self.cargar(); self.alcambiar()


class ControlArca(ctk.CTkToplevel):
    def __init__(self, parent, api: ApiCompras):
        super().__init__(parent)
        self.api, self.cruce = api, None
        self.title("Control contra ARCA"); self.geometry("1000x540")
        try:
            self.empresas = {f["empresas"]["nombre"]: f["empresa_id"] for f in api.listar_facturas(limite=5000)}
            for e in api._pedir("GET", "/rest/v1/empresas", params={"select": "id,nombre"}).json(): self.empresas[e["nombre"]] = e["id"]
        except ErrorApi as e:
            messagebox.showerror("Compras", str(e)); self.empresas = {}
        barra = ctk.CTkFrame(self); barra.pack(fill="x", padx=8, pady=8)
        ctk.CTkLabel(barra, text="Empresa:").pack(side="left", padx=4)
        self.cb = ctk.CTkComboBox(barra, values=sorted(self.empresas) or ["—"], width=200); self.cb.pack(side="left")
        ctk.CTkButton(barra, text="Elegir CSV de «Mis Comprobantes → Recibidos»…", command=self.elegir).pack(side="left", padx=8)
        ctk.CTkButton(barra, text="Exportar a Excel", width=130, command=self.exportar).pack(side="left")
        self.res = ctk.CTkLabel(self, text="Descargá de ARCA el CSV de la empresa elegida y cargalo acá.", anchor="w"); self.res.pack(fill="x", padx=10)
        self.nb = ttk.Notebook(self); self.nb.pack(fill="both", expand=True, padx=8, pady=8)
        self.t1 = _tabla(self.nb, [("f", "Fecha", 90), ("tipo", "Tipo", 50), ("pv", "PV", 50), ("n", "Número", 90), ("cuit", "CUIT emisor", 110), ("e", "Emisor", 300), ("total", "Total", 110)])
        self.t2 = _tabla(self.nb, [("f", "Emisión", 90), ("tipo", "Tipo", 50), ("pv", "PV", 50), ("n", "Número", 90), ("cuit", "CUIT", 110), ("e", "Proveedor", 300), ("total", "Total", 110), ("est", "Estado", 90)])
        self.t3 = _tabla(self.nb, [("tipo", "Tipo", 50), ("pv", "PV", 50), ("n", "Número", 90), ("cuit", "CUIT", 110), ("a", "Total ARCA", 120), ("p", "Total portal", 120)])
        for t, nombre in ((self.t1, "En ARCA, no subidas"), (self.t2, "En portal, no en ARCA"), (self.t3, "Importes distintos")): self.nb.add(t, text=nombre)

    def elegir(self):
        ruta = filedialog.askopenfilename(filetypes=[("CSV", "*.csv"), ("Todos", "*.*")])
        empresa_id = self.empresas.get(self.cb.get())
        if not ruta or not empresa_id: return
        try:
            try: texto = open(ruta, encoding="utf-8-sig").read()
            except UnicodeDecodeError: texto = open(ruta, encoding="latin-1").read()
            arca = leer_csv_arca(texto)
            portal = self.api.listar_facturas({"empresa_id": f"eq.{empresa_id}"}, limite=5000)
        except (ValueError, ErrorApi, OSError) as e:
            return messagebox.showerror("Compras", f"No se pudo leer el archivo:\n{e}")
        self.cruce = c = cruzar(arca, portal)
        for t in (self.t1, self.t2, self.t3): t.delete(*t.get_children())
        for x in c.en_arca_sin_portal: self.t1.insert("", "end", values=(x.fecha, x.tipo, x.punto_venta, x.numero, x.cuit_emisor, x.emisor, _plata(x.total)))
        for f in c.en_portal_sin_arca: self.t2.insert("", "end", values=(f["fecha_emision"], f["tipo_cbte"], f["punto_venta"], f["numero"], f["proveedores"]["cuit"], f["proveedores"]["razon_social"], _plata(Decimal(str(f["total"]))), f["estado"]))
        for a, f in c.importes_distintos: self.t3.insert("", "end", values=(a.tipo, a.punto_venta, a.numero, a.cuit_emisor, _plata(a.total), _plata(Decimal(str(f["total"])))))
        self.res.configure(text=f"{len(arca)} comprobantes en ARCA · {c.coinciden} coinciden · {len(c.en_arca_sin_portal)} sin subir · {len(c.en_portal_sin_arca)} del portal no están en ARCA · {len(c.importes_distintos)} con importe distinto")

    def exportar(self):
        if not self.cruce: return messagebox.showinfo("Compras", "Primero cargá el CSV de ARCA.")
        ruta = filedialog.asksaveasfilename(defaultextension=".xlsx", initialfile=f"control_arca_{date.today():%Y%m%d}.xlsx", filetypes=[("Excel", "*.xlsx")])
        if ruta: exportar_cruce(self.cruce, ruta); messagebox.showinfo("Compras", f"Guardado en\n{ruta}")
