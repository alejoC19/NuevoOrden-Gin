"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { leerPdf } from "@/lib/pdf";
import { extraerDatosDeTexto } from "@/lib/texto";

interface Empresa { id: string; nombre: string; cuit: string | null }
const vacio = { tipo_cbte: "A", punto_venta: "", numero: "", fecha_emision: "", neto: "", iva: "", percepciones: "0", otros_tributos: "0", total: "", cae: "", nro_orden_compra: "", observaciones: "" };
const MAX = 4 * 1024 * 1024; // Vercel corta el cuerpo en 4,5 MB

export default function SubirForm({ empresas, proveedores }: { empresas: Empresa[]; proveedores?: { id: string; razon_social: string; cuit: string }[] | null }) {
  const router = useRouter();
  const [empresaId, setEmpresaId] = useState(empresas[0]?.id ?? "");
  const [pdf, setPdf] = useState<File | null>(null);
  const [xml, setXml] = useState<File | null>(null);
  const [proveedorId, setProveedorId] = useState("");
  const [d, setD] = useState(vacio);
  const [cuits, setCuits] = useState<{ emisor: string | null; receptor: string | null }>({ emisor: null, receptor: null });
  const [letra, setLetra] = useState("A");
  const [percDetalle, setPercDetalle] = useState<{ tipo: string; importe: number }[] | null>(null); // leído del texto del PDF (ej. AySA)
  const [origen, setOrigen] = useState<"qr" | "texto" | "manual" | "xml" | null>(null);
  const [avisoXml, setAvisoXml] = useState<string | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [errores, setErrores] = useState<string[]>([]);
  const set = (k: keyof typeof vacio) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setD({ ...d, [k]: e.target.value });

  async function elegirArchivo(file: File | null) {
    setErrores([]); setLetra("A"); setPercDetalle(null); setPdf(null); setOrigen(null); setD(vacio); setCuits({ emisor: null, receptor: null });
    if (!file) return;
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) return setErrores(["Solo se aceptan archivos PDF."]);
    if (file.size > MAX) return setErrores(["El PDF supera el máximo de 4 MB."]);
    setPdf(file); setLeyendo(true);
    try {
      const { qr, texto } = await leerPdf(file);
      if (qr) {
        setCuits({ emisor: qr.cuitEmisor, receptor: qr.cuitReceptor }); setLetra(qr.letra);
        setD({ ...vacio, tipo_cbte: qr.tipoCbte, punto_venta: String(qr.puntoVenta), numero: String(qr.numero), fecha_emision: qr.fechaEmision, total: String(qr.total), cae: qr.cae });
        setOrigen("qr");
      } else {
        const t = extraerDatosDeTexto(texto);
        if (t.numero || t.total || t.cuits.length) {
          const emp = empresas.find((x) => x.id === empresaId);
          const emisor = t.cuits.find((c) => c !== emp?.cuit) ?? null;
          setCuits({ emisor, receptor: emp?.cuit && t.cuits.includes(emp.cuit) ? emp.cuit : null });
          setD({ ...vacio, tipo_cbte: t.tipo ?? "A", punto_venta: t.puntoVenta ? String(t.puntoVenta) : "", numero: t.numero ? String(t.numero) : "", fecha_emision: t.fechaEmision ?? "", neto: t.neto ? String(t.neto) : "", iva: t.iva ? String(t.iva) : "", percepciones: String(t.percepciones ?? 0), otros_tributos: String(t.otrosTributos ?? 0), total: t.total ? String(t.total) : "", cae: t.cae ?? "" });
          setPercDetalle(t.percepcionesDetalle ?? null);
          setOrigen("texto");
        } else setOrigen("manual");
      }
    } catch { setOrigen("manual"); } finally { setLeyendo(false); }
    if (xml) await aplicarXml(xml, empresaId);
  }

  // El XML de ARCA es la fuente más fiable: si se puede leer, pisa lo que salió del PDF
  async function aplicarXml(file: File | null, empresa: string) {
    setAvisoXml(null);
    if (!file) return;
    const fd = new FormData(); fd.set("xml", file); fd.set("empresa_id", empresa);
    try {
      const res = await fetch("/api/facturas/leer", { method: "POST", body: fd });
      const r = await res.json();
      if (!res.ok) return setAvisoXml(r.error ?? "No pudimos leer el XML.");
      if (r.fuente !== "xml") return setAvisoXml(r.aviso ?? "El XML está incompleto: se usan los datos del PDF.");
      const x = r.datos;
      setD((p) => ({ ...p, tipo_cbte: x.tipoCbte, punto_venta: String(x.puntoVenta), numero: String(x.numero), fecha_emision: x.fechaEmision,
        neto: x.neto != null ? String(x.neto) : p.neto, iva: x.iva != null ? String(x.iva) : p.iva,
        otros_tributos: String((x.otrosTributos ?? 0) + (x.noGravado ?? 0)), total: String(x.total), cae: x.cae ?? p.cae }));
      setCuits({ emisor: x.cuitEmisor ?? null, receptor: x.cuitReceptor ?? null }); setLetra(x.letra); setOrigen("xml");
    } catch { setAvisoXml("No pudimos leer el XML."); }
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!pdf) return setErrores(["Elegí el PDF de la factura."]);
    if (proveedores && !proveedorId) return setErrores(["Elegí el proveedor."]);
    setEnviando(true); setErrores([]);
    const fd = new FormData();
    fd.set("pdf", pdf); fd.set("empresa_id", empresaId);
    if (xml) fd.set("xml", xml);
    if (proveedores) fd.set("proveedor_id", proveedorId);
    Object.entries(d).forEach(([k, v]) => fd.set(k, v));
    fd.set("letra", letra); fd.set("cuit_emisor", cuits.emisor ?? ""); fd.set("cuit_receptor", cuits.receptor ?? ""); fd.set("origen", origen ?? "manual");
    if (percDetalle) fd.set("percepciones_detalle", JSON.stringify(percDetalle));
    const res = await fetch("/api/facturas/upload", { method: "POST", body: fd });
    const body = await res.json().catch(() => ({}));
    setEnviando(false);
    if (!res.ok) return setErrores(body.errores ?? ["No se pudo subir la factura. Probá de nuevo."]);
    router.push(body.estado === "en_revision" ? "/facturas?ok=revision" : "/facturas?ok=1"); router.refresh();
  }

  const num = (k: keyof typeof vacio, label: string) => (
    <div><label className="label" htmlFor={k}>{label}</label><input id={k} inputMode="decimal" required className="input" value={d[k]} onChange={set(k)} /></div>
  );

  return (
    <form onSubmit={enviar} className="card max-w-3xl" aria-label="Subir factura">
      <h1 className="mb-2 text-lg font-semibold">Subir factura</h1>
      {proveedores && (<>
        <label className="label" htmlFor="proveedor">Proveedor (cargás la factura en su nombre)</label>
        <select id="proveedor" className="input" value={proveedorId} onChange={(e) => setProveedorId(e.target.value)}>
          <option value="">Elegí un proveedor…</option>{proveedores.map((x) => <option key={x.id} value={x.id}>{x.razon_social} ({x.cuit})</option>)}
        </select>
      </>)}
      <label className="label" htmlFor="empresa">Empresa a la que facturás</label>
      <select id="empresa" className="input" value={empresaId} onChange={(e) => setEmpresaId(e.target.value)}>
        {empresas.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
      </select>
      <label className="label" htmlFor="pdf">Factura en PDF (máx. 4 MB)</label>
      <input id="pdf" type="file" accept="application/pdf" className="input" onChange={(e) => elegirArchivo(e.target.files?.[0] ?? null)} />
      <label className="label" htmlFor="xml">XML de ARCA (opcional)</label>
      <input id="xml" type="file" accept=".xml,application/xml,text/xml" className="input" onChange={(e) => { const f = e.target.files?.[0] ?? null; setXml(f); if (pdf) void aplicarXml(f, empresaId); }} />
      {avisoXml && <p role="status" className="mt-2 text-sm text-amber-700">{avisoXml}</p>}
      {leyendo && <p className="mt-2 text-sm text-gray-500">Leyendo el PDF…</p>}
      {origen === "xml" && <p className="mt-2 text-sm font-medium text-green-700">✔ Leímos el XML de ARCA. Revisá los datos.</p>}
      {origen === "qr" && <p className="mt-2 text-sm font-medium text-green-700">✔ Leímos el QR de ARCA. Revisá los datos.</p>}
      {origen === "texto" && <p className="mt-2 text-sm text-amber-700">No encontramos el QR; completamos con el texto del PDF. Revisá bien los datos.</p>}
      {origen === "manual" && <p className="mt-2 text-sm text-amber-700">No pudimos leer el PDF. Completá los datos a mano.</p>}

      {pdf && !leyendo && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div><label className="label" htmlFor="tipo_cbte">Tipo</label>
              <select id="tipo_cbte" className="input" value={d.tipo_cbte} onChange={set("tipo_cbte")}>{["A", "B", "C", "M", "NC", "ND"].map((t) => <option key={t}>{t}</option>)}</select></div>
            {(d.tipo_cbte === "NC" || d.tipo_cbte === "ND") && (
              <div><label className="label" htmlFor="letra">Letra</label>
                <select id="letra" className="input" value={letra} onChange={(e) => setLetra(e.target.value)}>{["A", "B", "C", "M"].map((t) => <option key={t}>{t}</option>)}</select></div>
            )}
            {num("punto_venta", "Punto de venta")}{num("numero", "Número")}
            <div><label className="label" htmlFor="fecha_emision">Fecha de emisión</label><input id="fecha_emision" type="date" required className="input" value={d.fecha_emision} onChange={set("fecha_emision")} /></div>
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {num("neto", "Neto")}{num("iva", "IVA")}{num("percepciones", "Percepciones")}{num("otros_tributos", "Otros tributos")}
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {num("total", "Total")}
            <div><label className="label" htmlFor="cae">CAE</label><input id="cae" className="input" value={d.cae} onChange={set("cae")} /></div>
            <div className="md:col-span-2"><label className="label" htmlFor="oc">N.º de orden de compra (opcional)</label><input id="oc" className="input" value={d.nro_orden_compra} onChange={set("nro_orden_compra")} /></div>
          </div>
          <label className="label" htmlFor="obs">Observaciones (opcional)</label>
          <textarea id="obs" className="input" rows={2} value={d.observaciones} onChange={set("observaciones")} />
        </>
      )}
      {errores.length > 0 && <ul role="alert" className="mt-4 list-disc rounded-md bg-red-50 p-3 pl-7 text-sm text-red-700">{errores.map((x) => <li key={x}>{x}</li>)}</ul>}
      <button className="btn mt-5" disabled={!pdf || leyendo || enviando}>{enviando ? "Enviando…" : "Confirmar y enviar"}</button>
    </form>
  );
}
