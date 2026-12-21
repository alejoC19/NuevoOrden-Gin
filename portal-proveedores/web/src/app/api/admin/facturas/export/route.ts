import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { crearClienteServidor } from "@/lib/supabase/server";
import { esBackoffice } from "@/lib/auth";

// Excel con las facturas (mismos filtros que la bandeja). Solo admin.
export async function GET(req: Request) {
  const supabase = await crearClienteServidor();
  const { data: { user } } = await supabase.auth.getUser();
  if (!(await esBackoffice(supabase, user))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const u = new URL(req.url).searchParams;
  let q = supabase.from("facturas")
    .select("tipo_cbte, letra, punto_venta, numero, fecha_emision, cae, neto, iva, percepciones, otros_tributos, total, estado, motivo_observacion, concepto, centro_costo, fecha_subida, empresas(nombre), proveedores(cuit, razon_social)")
    .order("fecha_subida", { ascending: false }).limit(5000);
  for (const [k, col] of [["empresa", "empresa_id"], ["estado", "estado"]] as const) if (u.get(k)) q = q.eq(col, u.get(k)!);
  if (u.get("desde")) q = q.gte("fecha_emision", u.get("desde")!);
  if (u.get("hasta")) q = q.lte("fecha_emision", u.get("hasta")!);
  const { data, error } = await q;
  if (error) return NextResponse.json({ error: "No se pudo exportar." }, { status: 500 });

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Facturas");
  ws.columns = [
    { header: "Empresa", key: "empresa", width: 24 }, { header: "CUIT proveedor", key: "cuit", width: 14 }, { header: "Proveedor", key: "prov", width: 34 },
    { header: "Comprobante", key: "cbte", width: 18 }, { header: "Emisión", key: "fecha", width: 12 }, { header: "Neto", key: "neto", width: 14 },
    { header: "IVA", key: "iva", width: 14 }, { header: "Percepciones", key: "perc", width: 14 }, { header: "Otros tributos", key: "otros", width: 14 },
    { header: "Total", key: "total", width: 14 }, { header: "CAE", key: "cae", width: 18 }, { header: "Estado", key: "estado", width: 12 },
    { header: "Concepto", key: "concepto", width: 12 }, { header: "Centro de costo", key: "cc", width: 16 }, { header: "Motivo", key: "motivo", width: 30 },
  ];
  ws.getRow(1).font = { bold: true };
  for (const f of data ?? []) {
    const e = f.empresas as unknown as { nombre: string } | null;
    const p = f.proveedores as unknown as { cuit: string; razon_social: string } | null;
    ws.addRow({
      empresa: e?.nombre, cuit: p?.cuit, prov: p?.razon_social,
      cbte: `${f.tipo_cbte} ${String(f.punto_venta).padStart(4, "0")}-${String(f.numero).padStart(8, "0")}`,
      fecha: f.fecha_emision, neto: Number(f.neto), iva: Number(f.iva), perc: Number(f.percepciones), otros: Number(f.otros_tributos),
      total: Number(f.total), cae: f.cae, estado: f.estado, concepto: f.concepto, cc: f.centro_costo, motivo: f.motivo_observacion,
    });
  }
  for (const k of ["neto", "iva", "perc", "otros", "total"]) ws.getColumn(k).numFmt = "#,##0.00";
  const buf = await wb.xlsx.writeBuffer();
  return new NextResponse(buf as ArrayBuffer, { headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": `attachment; filename="facturas.xlsx"`,
  } });
}
