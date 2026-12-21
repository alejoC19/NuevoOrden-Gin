-- FASE 2 (parte 2): ingesta y deduplicación. Aditiva: el código viejo sigue insertando como antes.
alter table facturas
  add column origen          text not null default 'portal' check (origen in ('portal','mail')),
  add column confianza_ocr   numeric(5,2) check (confianza_ocr is null or confianza_ocr between 0 and 100),
  add column fecha_vencimiento date,
  add column xml_path        text,
  add column hash_xml        text,
  add column duplicada_de    uuid references facturas(id),
  add column creado_por      uuid references auth.users(id),
  add column updated_at      timestamptz not null default now();

comment on column facturas.origen is 'Por dónde llegó: portal o mail. Misma tabla para ambos.';
comment on column facturas.fecha_vencimiento is 'fecha_emision + proveedores.dias_pago (se calcula al ingresar).';
comment on column facturas.duplicada_de is 'Si estado = duplicada: la factura original.';

update facturas f set fecha_vencimiento = f.fecha_emision + p.dias_pago from proveedores p where p.id = f.proveedor_id;

-- Unicidad: la clave pasa a incluir la empresa, y las 'duplicada' no cuentan (se guardan para auditoría)
alter table facturas drop constraint facturas_unica;
create unique index facturas_clave_unica on facturas (empresa_id, proveedor_id, tipo_cbte, punto_venta, numero) where estado <> 'duplicada';
drop index facturas_hash_unico;
create unique index facturas_hash_unico on facturas (empresa_id, hash_pdf) where estado not in ('rechazada','duplicada');
create index facturas_posible_dup_idx on facturas (empresa_id, proveedor_id, total, fecha_emision);
create index facturas_origen_idx      on facturas (origen);
create index facturas_venc_idx        on facturas (empresa_id, fecha_vencimiento);
create index facturas_prov_idx        on facturas (proveedor_id);
create index facturas_emision_idx     on facturas (empresa_id, fecha_emision);

create or replace function facturas_touch() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;
create trigger facturas_touch_trg before update on facturas for each row execute function facturas_touch();

-- Bucket: además del PDF se acepta el XML de ARCA
update storage.buckets set allowed_mime_types = array['application/pdf','application/xml','text/xml'] where id = 'facturas';

-- facturas_guard: calcula el vencimiento, fija origen/creado_por y deja pasar la ingesta de ingestar_factura()
create or replace function facturas_guard() returns trigger
language plpgsql set search_path = public as $$
declare v_dias int;
begin
  if tg_op = 'INSERT' then
    select dias_pago into v_dias from proveedores where id = new.proveedor_id;
    if new.fecha_vencimiento is null then new.fecha_vencimiento := new.fecha_emision + coalesce(v_dias, 0); end if;
    -- ingestar_factura() (SECURITY DEFINER) ya decidió el estado: se respeta
    if coalesce(current_setting('app.ingesta', true), '') = '1' then return new; end if;
    if new.creado_por is null then new.creado_por := auth.uid(); end if;
  end if;

  if current_user in ('postgres','service_role')
     or puede_empresa(new.empresa_id, array['admin','aprobador','operador']::rol_usuario[]) then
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
    new.origen := 'portal'; new.confianza_ocr := null; new.duplicada_de := null; new.creado_por := auth.uid();
    return new;
  end if;

  if old.estado <> 'observada' then
    raise exception 'Solo se puede corregir una factura observada';
  end if;
  if new.proveedor_id <> old.proveedor_id or new.empresa_id <> old.empresa_id then
    raise exception 'No se puede cambiar proveedor ni empresa';
  end if;
  select dias_pago into v_dias from proveedores where id = new.proveedor_id;
  new.estado := 'subida';
  new.motivo_observacion := null;
  new.semana_carga := old.semana_carga; new.semana_pago := old.semana_pago;
  new.concepto := old.concepto; new.centro_costo := old.centro_costo;
  new.descargada_local := false; new.ruta_local := null;
  new.fecha_subida := now();
  new.fecha_aprobacion := old.fecha_aprobacion; new.fecha_pago := old.fecha_pago;
  new.detalle_impositivo := old.detalle_impositivo; new.exportada_bejerman := old.exportada_bejerman;
  new.origen := old.origen; new.confianza_ocr := old.confianza_ocr; new.duplicada_de := old.duplicada_de; new.creado_por := old.creado_por;
  new.fecha_vencimiento := new.fecha_emision + coalesce(v_dias, 0);
  return new;
end $$;

-- ingestar_factura(): ÚNICO punto de entrada de la ingesta (portal hoy, mail en la Fase 7).
-- Valida empresa/proveedor, deduplica y decide el estado. SECURITY DEFINER: se autoriza adentro.
create or replace function ingestar_factura(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_emp   uuid := (p->>'empresa_id')::uuid;
  v_prov  uuid := (p->>'proveedor_id')::uuid;
  v_tipo  tipo_cbte := (p->>'tipo_cbte')::tipo_cbte;
  v_pv    int    := (p->>'punto_venta')::int;
  v_num   bigint := (p->>'numero')::bigint;
  v_fecha date   := (p->>'fecha_emision')::date;
  v_total numeric := (p->>'total')::numeric;
  v_hash  text := p->>'hash_pdf';
  v_conf  numeric := nullif(p->>'confianza_ocr','')::numeric;
  v_origen text := coalesce(nullif(p->>'origen',''), 'portal');
  v_servicio boolean := coalesce(auth.jwt() ->> 'role', '') = 'service_role';
  v_dias int; v_dup uuid; v_posible uuid; v_id uuid;
  v_estado estado_factura := 'subida'; v_motivo text := null;
  v_pdf text := p->>'pdf_path'; v_xml text := nullif(p->>'xml_path','');
  v_perc jsonb := case when jsonb_typeof(p->'percepciones_proveedor') = 'array' then p->'percepciones_proveedor' else null end;
begin
  if not (v_servicio or v_prov = mi_proveedor_id()
          or puede_empresa(v_emp, array['admin','aprobador','operador']::rol_usuario[])) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if v_origen not in ('portal','mail') then raise exception 'Origen inválido'; end if;
  if not exists (select 1 from empresas where id = v_emp and activa) then raise exception 'La empresa no está activa'; end if;
  select dias_pago into v_dias from proveedores where id = v_prov and activo;
  if not found then raise exception 'El proveedor no está habilitado'; end if;

  -- 1) Duplicado exacto: misma clave (empresa+proveedor+tipo+PV+número) o mismo archivo (SHA-256)
  select id into v_dup from facturas
   where empresa_id = v_emp and (
         (proveedor_id = v_prov and tipo_cbte = v_tipo and punto_venta = v_pv and numero = v_num and estado <> 'duplicada')
      or (hash_pdf = v_hash and estado not in ('rechazada','duplicada')))
   order by fecha_subida limit 1;

  if v_dup is not null then
    v_estado := 'duplicada'; v_motivo := 'Duplicado exacto de otra factura ya cargada';
    select pdf_path into v_pdf from facturas where id = v_dup;   -- no se guarda dos veces el archivo
    v_xml := null;
  else
    -- 2) Posible duplicado: mismo proveedor, importe y fecha, distinto comprobante → revisión humana
    select id into v_posible from facturas
     where empresa_id = v_emp and proveedor_id = v_prov and total = v_total and fecha_emision = v_fecha
       and estado not in ('rechazada','duplicada') limit 1;
    if v_posible is not null then
      v_estado := 'en_revision'; v_motivo := 'Posible duplicado: mismo proveedor, importe y fecha que otra factura';
    -- 3) Confianza baja o faltan datos clave
    elsif v_conf is not null and v_conf < 90 then
      v_estado := 'en_revision'; v_motivo := 'Confianza de lectura baja (' || v_conf || ' %)';
    elsif coalesce(p->>'cuit_emisor','') = '' then
      v_estado := 'en_revision'; v_motivo := 'Faltan datos para validar la factura (CUIT del emisor): carga manual';
    end if;
  end if;

  perform set_config('app.ingesta', '1', true);
  insert into facturas (proveedor_id, empresa_id, tipo_cbte, letra, punto_venta, numero, fecha_emision, cae,
      neto, iva, percepciones, otros_tributos, total, moneda, nro_orden_compra, observaciones_proveedor,
      pdf_path, hash_pdf, xml_path, hash_xml, percepciones_proveedor, estado, motivo_observacion,
      origen, confianza_ocr, fecha_vencimiento, duplicada_de, creado_por)
  values (v_prov, v_emp, v_tipo, nullif(p->>'letra',''), v_pv, v_num, v_fecha, nullif(p->>'cae',''),
      coalesce((p->>'neto')::numeric,0), coalesce((p->>'iva')::numeric,0), coalesce((p->>'percepciones')::numeric,0),
      coalesce((p->>'otros_tributos')::numeric,0), v_total, coalesce(nullif(p->>'moneda',''),'ARS'),
      nullif(p->>'nro_orden_compra',''), nullif(p->>'observaciones_proveedor',''),
      v_pdf, v_hash, v_xml, nullif(p->>'hash_xml',''), v_perc, v_estado, v_motivo,
      v_origen, v_conf, v_fecha + coalesce(v_dias,0), v_dup, auth.uid())
  returning id into v_id;
  perform set_config('app.ingesta', '', true);

  if v_estado <> 'duplicada' then
    insert into proveedor_empresas (empresa_id, proveedor_id) values (v_emp, v_prov) on conflict do nothing;
  end if;
  return jsonb_build_object('id', v_id, 'estado', v_estado, 'motivo', v_motivo,
                            'duplicada_de', v_dup, 'posible_duplicado_de', v_posible);
end $$;

revoke execute on function ingestar_factura(jsonb) from public, anon;
grant  execute on function ingestar_factura(jsonb) to authenticated, service_role;
