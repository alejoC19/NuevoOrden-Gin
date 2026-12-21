import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { crearClienteServidor } from "@/lib/supabase/server";
import { esBackoffice } from "@/lib/auth";
import { camposDudosos } from "@/lib/dudosos";
import RevisionForm from "./RevisionForm";

// Revisión de una factura en_revision: muestra el PDF y los datos leídos, resalta los dudosos y deja corregir y aprobar.
export default async function Revision({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!(await esBackoffice(supabase, user))) redirect("/facturas");
  const { data: f } = await supabase.from("facturas")
    .select("id, estado, origen, confianza_ocr, motivo_observacion, tipo_cbte, letra, punto_venta, numero, fecha_emision, fecha_vencimiento, cae, neto, iva, percepciones, otros_tributos, total, duplicada_de, empresas(nombre), proveedores(cuit, razon_social)")
    .eq("id", id).maybeSingle();
  if (!f) notFound();
  const { data: conf } = await supabase.from("configuracion").select("valor").eq("clave", "tolerancia_redondeo").maybeSingle();
  const dudosos = camposDudosos({ ...f, neto: Number(f.neto), iva: Number(f.iva), percepciones: Number(f.percepciones), otros_tributos: Number(f.otros_tributos), total: Number(f.total),
    confianza_ocr: f.confianza_ocr === null ? null : Number(f.confianza_ocr) }, Number(conf?.valor ?? 1));
  const p = f.proveedores as unknown as { cuit: string; razon_social: string } | null;
  return (
    <div className="card">
      <div className="mb-3 flex items-center justify-between">
        <h1 className="text-lg font-semibold">Revisar factura</h1>
        <Link href="/admin/facturas?estado=en_revision" className="text-sm underline">← Volver a la bandeja</Link>
      </div>
      <p className="text-sm text-gray-600">{p?.razon_social} ({p?.cuit}) → {(f.empresas as unknown as { nombre: string } | null)?.nombre} · origen {f.origen}
        {f.confianza_ocr !== null && <> · confianza {Number(f.confianza_ocr)} %</>}</p>
      {f.motivo_observacion && <p className="mt-2 rounded-md bg-orange-50 p-3 text-sm text-orange-800">Motivo de la revisión: {f.motivo_observacion}</p>}
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <iframe title="PDF de la factura" src={`/api/facturas/${f.id}/pdf`} className="h-[640px] w-full rounded border" />
        <RevisionForm id={f.id} estado={f.estado} dudosos={dudosos}
          inicial={{ punto_venta: String(f.punto_venta), numero: String(f.numero), fecha_emision: f.fecha_emision, letra: f.letra ?? "", cae: f.cae ?? "",
            neto: String(f.neto), iva: String(f.iva), percepciones: String(f.percepciones), otros_tributos: String(f.otros_tributos), total: String(f.total) }} />
      </div>
    </div>
  );
}
