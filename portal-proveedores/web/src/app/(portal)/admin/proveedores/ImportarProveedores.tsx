"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { leerProveedoresCsv, type ResultadoCsv } from "@/lib/csv";

interface Prov { cuit: string; razon_social: string; email: string; invitado: boolean }

export default function ImportarProveedores({ existentes }: { existentes: Prov[] }) {
  const router = useRouter();
  const [csv, setCsv] = useState("");
  const [prev, setPrev] = useState<ResultadoCsv | null>(null);
  const [msg, setMsg] = useState("");
  const [fallas, setFallas] = useState<{ cuit: string; motivo: string }[]>([]);
  const [trabajando, setTrabajando] = useState(false);

  async function cargar(f: File | null) {
    if (!f) return;
    const t = await f.text(); setCsv(t); setPrev(leerProveedoresCsv(t)); setMsg(""); setFallas([]);
  }
  async function enviar(invitar: boolean) {
    setTrabajando(true); setMsg("");
    const r = await fetch("/api/admin/proveedores", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csv, invitar }) });
    const b = await r.json(); setTrabajando(false);
    if (!r.ok) return setMsg(b.error ?? "Error al importar.");
    setMsg(`Importados: ${b.importados}. Invitaciones enviadas: ${b.invitados}.`); setFallas(b.fallas ?? []); router.refresh();
  }
  const pendientes = existentes.filter((p) => !p.invitado).length;

  return (
    <div className="space-y-4">
      <div className="card">
        <h1 className="mb-1 text-lg font-semibold">Importar proveedores</h1>
        <p className="text-sm text-gray-500">CSV del maestro de Bejerman. Columnas: cuit, razón social, email (obligatorias); condición IVA, concepto, centro de costo (opcionales).</p>
        <input type="file" accept=".csv,text/csv" className="input mt-3" aria-label="Archivo CSV" onChange={(e) => cargar(e.target.files?.[0] ?? null)} />
        {prev && (
          <div className="mt-3 text-sm">
            <p className="text-green-700">{prev.validas.length} filas válidas.</p>
            {prev.errores.length > 0 && (<><p className="mt-2 font-medium text-red-700">{prev.errores.length} filas con problemas (no se importan):</p>
              <ul className="list-disc pl-6 text-red-700">{prev.errores.slice(0, 50).map((e, i) => <li key={i}>Línea {e.linea}: {e.motivo}</li>)}</ul></>)}
            <div className="mt-3 flex gap-2">
              <button className="btn" disabled={trabajando || !prev.validas.length} onClick={() => enviar(false)}>Importar sin invitar</button>
              <button className="btn" disabled={trabajando || !prev.validas.length} onClick={() => enviar(true)}>Importar e invitar</button>
            </div>
          </div>
        )}
        {msg && <p role="status" className="mt-3 text-sm">{msg}</p>}
        {fallas.length > 0 && <ul className="mt-2 list-disc pl-6 text-sm text-red-700">{fallas.map((f) => <li key={f.cuit}>{f.cuit}: {f.motivo}</li>)}</ul>}
      </div>
      <div className="card">
        <div className="mb-2 flex items-center justify-between"><h2 className="font-medium">Proveedores cargados ({existentes.length})</h2>
          {pendientes > 0 && <button className="btn" disabled={trabajando || !prev?.validas.length} onClick={() => enviar(true)}>Invitar a los {pendientes} sin invitación</button>}</div>
        <p className="mb-2 text-xs text-gray-500">«Invitar a los sin invitación» usa el último CSV cargado en esta pantalla.</p>
        <table className="w-full text-left text-sm"><thead className="text-xs uppercase text-gray-500"><tr><th>CUIT</th><th>Razón social</th><th>Email</th><th>Invitación</th></tr></thead>
          <tbody>{existentes.map((p) => (<tr key={p.cuit} className="border-t"><td className="py-1">{p.cuit}</td><td>{p.razon_social}</td><td>{p.email}</td><td>{p.invitado ? "✔ enviada" : "pendiente"}</td></tr>))}</tbody></table>
      </div>
    </div>
  );
}
