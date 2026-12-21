import { redirect } from "next/navigation";
import { crearClienteServidor } from "@/lib/supabase/server";
import { filasFactura, ErrorExport, type FacturaBej } from "@/lib/bejerman";
import { facturasParaExportar, mapaCodigos } from "@/lib/bejerman-datos";
import ExportarBejerman, { type Item } from "./ExportarBejerman";
import { esBackoffice } from "@/lib/auth";

// Exportación a Bejerman: elegís la empresa, completás lo que falte y bajás la planilla. Solo admin.
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const f = await searchParams;
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!(await esBackoffice(supabase, user))) redirect("/facturas");
  const { data: empresas } = await supabase.from("empresas").select("id, nombre").order("nombre");
  const empresaId = f.empresa ?? "";
  let items: Item[] = [];
  if (empresaId) {
    const facturas = (await facturasParaExportar(supabase, empresaId, f.ya === "1", f.semana)) as unknown as FacturaBej[];
    const codigos = await mapaCodigos(supabase, empresaId);
    items = facturas.map((x) => {
      const codigo = codigos.get(`${x.empresa_id}|${x.proveedor_id}`) ?? "";
      let error: string | null = null;
      try { filasFactura(x, codigo || undefined); } catch (e) { if (e instanceof ErrorExport) error = e.message; else throw e; }
      return {
        id: x.id, proveedor_id: x.proveedor_id, proveedor: x.proveedores.razon_social,
        comprobante: `${x.tipo_cbte} ${String(x.punto_venta).padStart(4, "0")}-${String(x.numero).padStart(8, "0")}`,
        neto: Number(x.neto), iva: Number(x.iva), percepciones: Number(x.percepciones), otros: Number(x.otros_tributos), total: Number(x.total),
        concepto: x.concepto, detalle: x.detalle_impositivo, percProveedor: (x as unknown as { percepciones_proveedor: Item["percProveedor"] }).percepciones_proveedor, codigo, error, yaExportada: !!x.exportada_bejerman,
      };
    });
  }
  return <ExportarBejerman empresas={empresas ?? []} empresaId={empresaId} incluirYa={f.ya === "1"} semana={f.semana ?? ""} items={items} />;
}
