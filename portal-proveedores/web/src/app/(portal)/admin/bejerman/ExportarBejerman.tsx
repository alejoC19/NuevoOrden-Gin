"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { LAYOUT, type DetalleImpositivo } from "@/lib/bejerman";

export interface Item {
  id: string; proveedor_id: string; proveedor: string; comprobante: string;
  neto: number; iva: number; percepciones: number; otros: number; total: number;
  concepto: string | null; detalle: DetalleImpositivo | null; percProveedor: { tipo: string; importe: number }[] | null; codigo: string; error: string | null; yaExportada: boolean;
}

const TASAS = [27, 21, 10.5, 5, 2.5, 0];
const etiquetaTasa = (t: number) => (t === 0 ? "0% (exento)" : `${String(t).replace(".", ",")}%`);
const CONCEPTOS = Object.entries(LAYOUT.conceptos as Record<string, string>);
const r2 = (n: number) => Math.round(n * 100) / 100;
const aNum = (s: string) => { const t = s.trim(); if (!t) return 0; const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); return Number.isFinite(n) ? n : NaN; };
const aTexto = (n: number | undefined) => (n ? String(n).replace(".", ",") : "");
const fmtMoneda = (n: number) => new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(n);

interface Linea { tasa: number; neto: string; iva: string }

/** Alícuota inicial: la guardada, o la que sale de neto e IVA de la factura. */
function lineasIniciales(it: Item): Linea[] {
  if (it.detalle?.alicuotas?.length) return it.detalle.alicuotas.map((a) => ({ tasa: a.tasa, neto: aTexto(a.neto), iva: aTexto(a.iva) }));
  const tasa = TASAS.find((t) => Math.abs((it.neto * t) / 100 - it.iva) <= 1);
  return [{ tasa: tasa ?? 21, neto: aTexto(it.neto), iva: aTexto(it.iva) }];
}

export function Tarjeta({ it, empresaId, alCambiar }: { it: Item; empresaId: string; alCambiar: () => void }) {
  const [codigo, setCodigo] = useState(it.codigo);
  const esConocido = !it.concepto || CONCEPTOS.some(([k]) => k === it.concepto?.toUpperCase());
  const [concepto, setConcepto] = useState((it.concepto ?? "").toUpperCase());
  const [otroConcepto, setOtroConcepto] = useState(!esConocido);
  const [lineas, setLineas] = useState<Linea[]>(lineasIniciales(it));
  const det = it.detalle;
  const [noGrav, setNoGrav] = useState(det?.no_gravado !== undefined ? aTexto(det.no_gravado) : aTexto(it.otros));
  // Percepciones: las del desglose guardado o, si no hay, las que el portal leyó del PDF
  const perc = (tipo: string) => aTexto((det ? det.percepciones : it.percProveedor)?.find((p) => p.tipo === tipo)?.importe);
  const [pIva, setPIva] = useState(perc("IVA"));
  const [pIibb, setPIibb] = useState(perc("IIBB_CABA"));
  const [pGcias, setPGcias] = useState(perc("GANANCIAS"));
  const [msg, setMsg] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const suma = r2(lineas.reduce((a, l) => a + aNum(l.neto) + aNum(l.iva), 0) + aNum(noGrav) + aNum(pIva) + aNum(pIibb) + aNum(pGcias));
  const cierra = Number.isFinite(suma) && Math.abs(suma - it.total) <= 1;
  const cambiarLinea = (i: number, c: Partial<Linea>) => setLineas(lineas.map((l, j) => {
    if (j !== i) return l;
    const n = { ...l, ...c };
    if ("tasa" in c || "neto" in c) n.iva = aTexto(r2((aNum(n.neto) * n.tasa) / 100)); // el IVA se calcula solo; se puede corregir a mano
    return n;
  }));

  async function guardar() {
    setOcupado(true); setMsg(null);
    try {
      if (codigo.trim() && codigo.trim() !== it.codigo) {
        const r = await fetch("/api/admin/bejerman/codigo", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ empresa_id: empresaId, proveedor_id: it.proveedor_id, codigo }) });
        if (!r.ok) throw new Error((await r.json()).error);
      }
      const percepciones = ([["IVA", pIva], ["IIBB_CABA", pIibb], ["GANANCIAS", pGcias]] as const).filter(([, v]) => aNum(v) !== 0).map(([tipo, v]) => ({ tipo, importe: aNum(v) }));
      const detalle: DetalleImpositivo = { alicuotas: lineas.map((l) => ({ tasa: l.tasa, neto: aNum(l.neto), iva: aNum(l.iva) })), no_gravado: aNum(noGrav), percepciones };
      const r2_ = await fetch(`/api/admin/facturas/${it.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ concepto, detalle }) });
      if (!r2_.ok) throw new Error((await r2_.json()).error);
      alCambiar();
    } catch (e) { setMsg((e as Error).message); } finally { setOcupado(false); }
  }

  const campo = "input !py-1.5 text-sm";
  return (
    <div className="rounded-lg border p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="font-medium">{it.proveedor}</div>
          <div className="text-sm text-gray-500">{it.comprobante}{it.yaExportada && " · ya exportada"} · Total <b>{fmtMoneda(it.total)}</b></div>
        </div>
        {it.error ? <span className="max-w-xs text-sm text-red-700">⚠ {it.error}</span> : <span className="text-sm text-emerald-700">✔ Lista para exportar</span>}
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div><label className="label">Código del proveedor en Bejerman</label>
          <input className={campo} value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="Ej. 704" /></div>
        <div><label className="label">Concepto</label>
          {otroConcepto
            ? <div className="flex gap-2"><input className={campo} value={concepto} onChange={(e) => setConcepto(e.target.value)} placeholder="Código de Bejerman" /><button type="button" className="text-sm text-blue-700 underline" onClick={() => { setOtroConcepto(false); setConcepto(""); }}>Lista</button></div>
            : <select className={campo} value={concepto} onChange={(e) => e.target.value === "__otro" ? (setOtroConcepto(true), setConcepto("")) : setConcepto(e.target.value)}>
                <option value="">Elegí un concepto…</option>
                {CONCEPTOS.map(([k, v]) => <option key={k} value={k}>{k} – {v}</option>)}
                <option value="__otro">Otro código…</option>
              </select>}
        </div>
      </div>

      <div className="mt-4">
        <div className="label">IVA (una línea por cada alícuota de la factura)</div>
        {lineas.map((l, i) => (
          <div key={i} className="mb-2 grid grid-cols-[8rem_1fr_1fr_auto] items-center gap-2">
            <select className={campo} aria-label="Alícuota de IVA" value={l.tasa} onChange={(e) => cambiarLinea(i, { tasa: Number(e.target.value) })}>
              {TASAS.map((t) => <option key={t} value={t}>{etiquetaTasa(t)}</option>)}
            </select>
            <input className={campo} aria-label="Neto" placeholder="Neto" value={l.neto} onChange={(e) => cambiarLinea(i, { neto: e.target.value })} />
            <input className={campo} aria-label="IVA" placeholder="IVA" value={l.iva} onChange={(e) => setLineas(lineas.map((x, j) => j === i ? { ...x, iva: e.target.value } : x))} />
            {lineas.length > 1 ? <button type="button" className="text-sm text-red-700" onClick={() => setLineas(lineas.filter((_, j) => j !== i))}>Quitar</button> : <span />}
          </div>
        ))}
        <button type="button" className="text-sm text-blue-700 underline" onClick={() => setLineas([...lineas, { tasa: 21, neto: "", iva: "" }])}>+ Agregar otra alícuota</button>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-4">
        <div><label className="label">Neto no gravado / exento</label><input className={campo} value={noGrav} onChange={(e) => setNoGrav(e.target.value)} placeholder="0" /></div>
        <div><label className="label">Percepción IVA</label><input className={campo} value={pIva} onChange={(e) => setPIva(e.target.value)} placeholder="0" /></div>
        <div><label className="label">Percepción IIBB CABA</label><input className={campo} value={pIibb} onChange={(e) => setPIibb(e.target.value)} placeholder="0" /></div>
        <div><label className="label">Percepción Ganancias</label><input className={campo} value={pGcias} onChange={(e) => setPGcias(e.target.value)} placeholder="0" /></div>
      </div>
      {it.percepciones > 0 && !det && !it.percProveedor && <p className="mt-2 text-xs text-gray-600">El proveedor cargó {fmtMoneda(it.percepciones)} de percepciones en total: repartilas entre IVA, IIBB CABA y Ganancias.</p>}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <span className={`text-sm ${cierra ? "text-emerald-700" : "text-amber-700"}`}>
          {cierra ? "✔ La suma coincide con el total" : `La suma es ${Number.isFinite(suma) ? fmtMoneda(suma) : "—"} y el total es ${fmtMoneda(it.total)}`}
        </span>
        <button className="btn" disabled={ocupado} onClick={guardar}>{ocupado ? "Guardando…" : "Guardar"}</button>
      </div>
      {msg && <p role="alert" className="mt-2 text-sm text-red-600">{msg}</p>}
    </div>
  );
}

export default function ExportarBejerman({ empresas, empresaId, incluirYa, semana, items }: { empresas: { id: string; nombre: string }[]; empresaId: string; incluirYa: boolean; semana: string; items: Item[] }) {
  const router = useRouter();
  const [informe, setInforme] = useState<string[] | null>(null);
  const [generando, setGenerando] = useState(false);
  const [formatoCuit, setFormatoCuit] = useState<"numero" | "texto" | "guiones">("numero");
  const listas = items.filter((i) => !i.error).length;

  async function generar() {
    setGenerando(true); setInforme(null);
    const r = await fetch("/api/admin/bejerman", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ empresa_id: empresaId, incluir_ya: incluirYa, semana, formato_cuit: formatoCuit }) });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      setGenerando(false);
      return setInforme([j.error ?? "No se pudo generar la planilla.", ...(j.errores ?? [])]);
    }
    const res = JSON.parse(decodeURIComponent(r.headers.get("X-Resumen") ?? "{}")) as { comprobantes: number; filas: number; errores: string[] };
    const nombre = /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") ?? "")?.[1] ?? "COMPRAS.xls";
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement("a"); a.href = url; a.download = nombre; a.click(); URL.revokeObjectURL(url);
    setInforme([`${nombre}: ${res.comprobantes} comprobante(s), ${res.filas} fila(s).`, ...(res.errores.length ? [`No se exportaron ${res.errores.length}:`, ...res.errores] : [])]);
    setGenerando(false); router.refresh();
  }

  return (
    <div className="card">
      <h1 className="mb-1 text-lg font-semibold">Exportar a Bejerman</h1>
      <p className="mb-4 text-sm text-gray-600">Cada empresa tiene su propia base en Bejerman, así que la planilla sale de a una empresa. Entran las facturas aprobadas o programadas que todavía no se exportaron.</p>
      <form className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4" aria-label="Filtros">
        <select name="empresa" defaultValue={empresaId} className="input" aria-label="Empresa"><option value="">Elegí la empresa…</option>{empresas.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select>
        <input name="semana" defaultValue={semana} className="input" placeholder="Semana de carga (opcional)" aria-label="Semana de carga" />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="ya" value="1" defaultChecked={incluirYa} /> Incluir ya exportadas</label>
        <button className="btn">Ver facturas</button>
      </form>
      {empresaId && (
        <>
          <div className="mb-3 flex items-center justify-between text-sm">
            <span>{items.length} factura(s): <b>{listas} listas</b>, {items.length - listas} con algo para completar.</span>
            <label className="flex items-center gap-2 text-xs text-gray-600">CUIT en la planilla
              <select className="input !w-auto !py-1 text-xs" value={formatoCuit} onChange={(e) => setFormatoCuit(e.target.value as typeof formatoCuit)} aria-label="Formato del CUIT">
                <option value="numero">Número (como el modelo)</option><option value="texto">Texto sin guiones</option><option value="guiones">Texto con guiones</option>
              </select></label>
            <button className="btn" onClick={generar} disabled={generando || listas === 0}>{generando ? "Generando…" : `Generar planilla (${listas})`}</button>
          </div>
          {informe && <div className="mb-3 rounded border border-gray-300 bg-gray-50 p-3 text-sm" role="status">{informe.map((l, i) => <div key={i}>{l}</div>)}</div>}
          <div className="space-y-4">
            {items.map((it) => <Tarjeta key={it.id + it.codigo + (it.concepto ?? "") + JSON.stringify(it.detalle)} it={it} empresaId={empresaId} alCambiar={() => router.refresh()} />)}
            {items.length === 0 && <p className="py-6 text-center text-gray-500">No hay facturas aprobadas para exportar de esa empresa.</p>}
          </div>
        </>
      )}
    </div>
  );
}
