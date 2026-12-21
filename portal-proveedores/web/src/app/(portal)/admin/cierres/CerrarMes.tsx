"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function CerrarMes({ empresas, mesInicial, puedeAdministrar }: { empresas: { id: string; nombre: string }[]; mesInicial: string; puedeAdministrar: boolean }) {
  const router = useRouter();
  const [empresa, setEmpresa] = useState(empresas[0]?.id ?? "");
  const [mes, setMes] = useState(mesInicial);
  const [msg, setMsg] = useState<string | null>(null);
  async function enviar(accion: "cerrar" | "reabrir") {
    setMsg(null);
    const r = await fetch("/api/admin/cierres", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ empresa_id: empresa, periodo: mes, accion }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return setMsg(d.error ?? "No se pudo completar.");
    setMsg(accion === "cerrar" ? "Mes cerrado." : "Mes reabierto."); router.refresh();
  }
  return (
    <div className="card">
      <h1 className="mb-1 text-lg font-semibold">Cierre mensual</h1>
      <p className="mb-4 text-sm text-gray-500">Cerrar un mes bloquea el alta de facturas con fecha de emisión en ese mes. No se puede cerrar con facturas sin aprobar o en revisión. Solo un administrador cierra o reabre.</p>
      <div className="flex flex-wrap items-end gap-3">
        <div><label className="label" htmlFor="emp">Empresa</label><select id="emp" className="input w-60" value={empresa} onChange={(e) => setEmpresa(e.target.value)}>{empresas.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select></div>
        <div><label className="label" htmlFor="mes">Mes</label><input id="mes" type="month" className="input w-44" value={mes} onChange={(e) => setMes(e.target.value)} /></div>
        {puedeAdministrar && <><button className="btn" onClick={() => enviar("cerrar")}>Cerrar mes</button><button className="text-sm underline" onClick={() => enviar("reabrir")}>Reabrir</button></>}
      </div>
      {msg && <p role="status" className="mt-3 text-sm">{msg}</p>}
    </div>
  );
}
