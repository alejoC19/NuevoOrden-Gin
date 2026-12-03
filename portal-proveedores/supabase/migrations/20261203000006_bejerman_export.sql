-- Letra del comprobante (necesaria para NC/ND), desglose impositivo para Bejerman y marca de exportación
alter table facturas
  add column letra text check (letra in ('A','B','C','M')),
  add column detalle_impositivo jsonb,
  add column exportada_bejerman timestamptz;
comment on column facturas.detalle_impositivo is
  'Desglose para Bejerman: {"alicuotas":[{"tasa":27,"neto":0,"iva":0}],"no_gravado":0,"percepciones":[{"tipo":"IVA"|"IIBB_CABA"|"GANANCIAS","importe":0}]}';

-- Cada empresa tiene su propia base en Bejerman: el código del proveedor es por empresa
create table proveedor_codigos_bejerman (
  empresa_id   uuid not null references empresas(id),
  proveedor_id uuid not null references proveedores(id) on delete cascade,
  codigo       text not null check (trim(codigo) <> ''),
  primary key (empresa_id, proveedor_id)
);
create index pcb_proveedor_idx on proveedor_codigos_bejerman (proveedor_id);
alter table proveedor_codigos_bejerman enable row level security;
create policy pcb_admin on proveedor_codigos_bejerman for all to authenticated using (es_admin()) with check (es_admin());

-- facturas_guard(): ahora también protege detalle_impositivo y exportada_bejerman (ver migración 3 para el resto)
create or replace function facturas_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if es_admin() or current_user in ('postgres','service_role') then
    if tg_op = 'UPDATE' and new.estado = 'aprobada' and old.estado <> 'aprobada' then
      new.fecha_aprobacion := now();
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.estado := 'subida';
    new.motivo_observacion := null;
    new.semana_carga := null; new.semana_pago := null;
    new.concepto := null; new.centro_costo := null;
    new.descargada_local := false; new.ruta_local := null;
    new.fecha_subida := now();
    new.fecha_aprobacion := null; new.fecha_pago := null;
    new.detalle_impositivo := null; new.exportada_bejerman := null;
    return new;
  end if;

  if old.estado <> 'observada' then
    raise exception 'Solo se puede corregir una factura observada';
  end if;
  if new.proveedor_id <> old.proveedor_id or new.empresa_id <> old.empresa_id then
    raise exception 'No se puede cambiar proveedor ni empresa';
  end if;
  new.estado := 'subida';
  new.motivo_observacion := null;
  new.semana_carga := old.semana_carga; new.semana_pago := old.semana_pago;
  new.concepto := old.concepto; new.centro_costo := old.centro_costo;
  new.descargada_local := false; new.ruta_local := null;
  new.fecha_subida := now();
  new.fecha_aprobacion := old.fecha_aprobacion; new.fecha_pago := old.fecha_pago;
  new.detalle_impositivo := old.detalle_impositivo; new.exportada_bejerman := old.exportada_bejerman;
  return new;
end $$;
