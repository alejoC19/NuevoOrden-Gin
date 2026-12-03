"""Ejecución autónoma del módulo Compras:  python main.py"""
import customtkinter as ctk
from tkinter import messagebox

from compras.api import ErrorApi
from compras.ui import crear_modulo_compras

if __name__ == "__main__":
    ctk.set_appearance_mode("light")
    app = ctk.CTk()
    app.title("gestion_cc · Compras")
    app.geometry("1280x700")
    try:
        crear_modulo_compras(app)
    except (ErrorApi, FileNotFoundError, ValueError) as e:
        messagebox.showerror("Compras", str(e))
        raise SystemExit(1)
    app.mainloop()
