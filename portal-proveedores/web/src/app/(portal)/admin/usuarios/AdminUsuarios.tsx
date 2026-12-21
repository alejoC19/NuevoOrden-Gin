"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

type Fila = { auth_user_id: string; empresa_id: string; rol: string; activo: boolean; email: string };
const ROLES = [["direccion", "Dirección (solo ve)"], ["admin", "Administrador"], ["aprobador", "Aprobador"], ["operador", "Operador"]];

export default function AdminUsuarios({ empresas, usuarios, yo }: { empresas: { id: string; nombre: string }[]; usuarios: Fila[]; yo: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const nombre = (id: string) => empresas.find((e) => e.id === id)?.nombre ?? id;

  async function llamar(metodo: "POST" | "PATCH", cuerpo: object) {
    setMsg("Guardando…");
    const r = await fetch("/api/admin/usuarios", { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
    const d = await r.json().catch(() => ({}));
    setMsg(r.ok ? (d.invitado ? "Listo. Le mandamos la invitación por mail." : "Listo.") : d.error ?? "No se pudo guardar.");
    if (r.ok) router.refresh();
  }

  async function alta(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    await llamar("POST", { email: String(f.get("email")), empresa_id: String(f.get("empresa_id")), rol: String(f.get("rol")) });
    ev.currentTarget.reset();
  }

  return (
    <div className="card">
      <h1 className="mb-4 text-lg font-semibold">Usuarios de back office</h1>
      <form onSubmit={alta} className="mb-6 grid grid-cols-1 gap-3 md:grid-cols-4" aria-label="Agregar usuario">
        <input name="email" type="email" required placeholder="mail del usuario" className="input" aria-label="Mail" />
        <select name="empresa_id" required className="input" aria-label="Empresa">{empresas.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select>
        <select name="rol" required className="input" aria-label="Rol">{ROLES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
        <button className="btn">Agregar / invitar</button>
      </form>
      <p role="status" className="mb-3 text-sm text-gray-600">{msg}</p>
      <table className="w-full text-left text-sm">
        <thead className="text-xs uppercase text-gray-500"><tr><th className="py-2">Usuario</th><th>Empresa</th><th>Rol</th><th>Activo</th></tr></thead>
        <tbody>
          {usuarios.map((u) => (
            <tr key={u.auth_user_id + u.empresa_id} className="border-t">
              <td className="py-2">{u.email}{u.auth_user_id === yo && <span className="ml-1 text-xs text-gray-500">(vos)</span>}</td>
              <td>{nombre(u.empresa_id)}</td>
              <td>
                <select value={u.rol} className="input" aria-label={`Rol de ${u.email} en ${nombre(u.empresa_id)}`}
                  onChange={(e) => llamar("PATCH", { auth_user_id: u.auth_user_id, empresa_id: u.empresa_id, rol: e.target.value })}>
                  {ROLES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                </select>
              </td>
              <td><input type="checkbox" checked={u.activo} disabled={u.auth_user_id === yo} aria-label={`${u.email} activo en ${nombre(u.empresa_id)}`}
                onChange={(e) => llamar("PATCH", { auth_user_id: u.auth_user_id, empresa_id: u.empresa_id, activo: e.target.checked })} /></td>
            </tr>
          ))}
          {!usuarios.length && <tr><td colSpan={4} className="py-6 text-center text-gray-500">Todavía no hay usuarios.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
