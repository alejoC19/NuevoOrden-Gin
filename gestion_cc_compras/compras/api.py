"""Cliente mínimo de Supabase (Auth + PostgREST + Storage) con el usuario de back office."""
import requests

SELECT_FACTURAS = ("*,empresas(nombre,cuit),"
                   "proveedores(razon_social,cuit,dias_pago,concepto_default,centro_costo_default)")


class ErrorApi(Exception):
    pass


class ApiCompras:
    def __init__(self, url: str, anon_key: str, sesion: requests.Session | None = None):
        self.url, self.anon_key = url.rstrip("/"), anon_key
        self.http = sesion or requests.Session()
        self.token: str | None = None
        self.refresh: str | None = None

    # -- Auth ---------------------------------------------------------------
    def login(self, email: str, password: str) -> None:
        r = self.http.post(f"{self.url}/auth/v1/token?grant_type=password",
                           headers={"apikey": self.anon_key}, json={"email": email, "password": password}, timeout=30)
        if r.status_code != 200:
            raise ErrorApi("Email o contraseña incorrectos.")
        d = r.json()
        if (d.get("user", {}).get("app_metadata", {}) or {}).get("rol") != "admin":
            raise ErrorApi("Este usuario no tiene rol de back office (admin).")
        self.token, self.refresh = d["access_token"], d.get("refresh_token")

    def _renovar(self) -> bool:
        if not self.refresh:
            return False
        r = self.http.post(f"{self.url}/auth/v1/token?grant_type=refresh_token",
                           headers={"apikey": self.anon_key}, json={"refresh_token": self.refresh}, timeout=30)
        if r.status_code != 200:
            return False
        d = r.json()
        self.token, self.refresh = d["access_token"], d.get("refresh_token")
        return True

    def _pedir(self, metodo: str, ruta: str, **kw) -> requests.Response:
        if not self.token:
            raise ErrorApi("No hay sesión iniciada.")
        for intento in (1, 2):
            h = {"apikey": self.anon_key, "Authorization": f"Bearer {self.token}", **kw.pop("headers", {})}
            r = self.http.request(metodo, f"{self.url}{ruta}", headers=h, timeout=60, **kw)
            if r.status_code == 401 and intento == 1 and self._renovar():
                continue
            if r.status_code >= 400:
                try:
                    msg = r.json().get("message") or r.text[:200]
                except ValueError:
                    msg = r.text[:200]
                raise ErrorApi(f"Error {r.status_code} de Supabase: {msg}")
            return r
        raise ErrorApi("Sesión vencida.")

    # -- Datos --------------------------------------------------------------
    def listar_facturas(self, filtros: dict[str, str] | None = None, limite: int = 1000) -> list[dict]:
        """filtros: columna -> 'eq.valor' / 'neq.valor' / 'in.(a,b)' (sintaxis PostgREST)."""
        params = {"select": SELECT_FACTURAS, "order": "fecha_subida.desc", "limit": str(limite), **(filtros or {})}
        return self._pedir("GET", "/rest/v1/facturas", params=params).json()

    def actualizar_factura(self, factura_id: str, cambios: dict) -> dict:
        r = self._pedir("PATCH", "/rest/v1/facturas", params={"id": f"eq.{factura_id}"}, json=cambios,
                        headers={"Prefer": "return=representation"})
        filas = r.json()
        if not filas:
            raise ErrorApi("La factura no existe o no tenés permiso para modificarla.")
        return filas[0]

    def descargar_pdf(self, pdf_path: str) -> bytes:
        return self._pedir("GET", f"/storage/v1/object/authenticated/facturas/{pdf_path}").content

    def listar_proveedores(self) -> list[dict]:
        return self._pedir("GET", "/rest/v1/proveedores", params={"select": "*", "order": "razon_social"}).json()

    def actualizar_proveedor(self, proveedor_id: str, cambios: dict) -> dict:
        r = self._pedir("PATCH", "/rest/v1/proveedores", params={"id": f"eq.{proveedor_id}"}, json=cambios,
                        headers={"Prefer": "return=representation"})
        if not r.json():
            raise ErrorApi("El proveedor no existe o no tenés permiso para modificarlo.")
        return r.json()[0]

    def registrar_op(self, empresa_id: str, proveedor_id: str, semana: str, nro_op: str, fecha_pago: str, facturas: list[str]) -> str:
        """Crea la OP y pasa las facturas a «pagada» en una sola transacción (función registrar_op de la base)."""
        r = self._pedir("POST", "/rest/v1/rpc/registrar_op", json={
            "p_empresa": empresa_id, "p_proveedor": proveedor_id, "p_semana": semana,
            "p_nro": nro_op, "p_fecha": fecha_pago, "p_facturas": facturas})
        return r.json()

    def listar_empresas(self) -> list[dict]:
        return self._pedir("GET", "/rest/v1/empresas", params={"select": "id,nombre,cuit", "order": "nombre"}).json()

    def listar_codigos_bejerman(self) -> dict[tuple[str, str], str]:
        filas = self._pedir("GET", "/rest/v1/proveedor_codigos_bejerman", params={"select": "*", "limit": "20000"}).json()
        return {(c["empresa_id"], c["proveedor_id"]): c["codigo"] for c in filas}

    def guardar_codigos_bejerman(self, empresa_id: str, codigos: dict[str, str]) -> None:
        """codigos: proveedor_id → código. Inserta o actualiza."""
        cuerpo = [{"empresa_id": empresa_id, "proveedor_id": p, "codigo": c} for p, c in codigos.items()]
        self._pedir("POST", "/rest/v1/proveedor_codigos_bejerman", params={"on_conflict": "empresa_id,proveedor_id"}, json=cuerpo,
                    headers={"Prefer": "resolution=merge-duplicates,return=minimal"})
