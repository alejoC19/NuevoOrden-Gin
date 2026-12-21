-- FASE 4: aprobación por monto, órdenes de pago (crear → aprobar → programar → pagar / anular), pagos y auditoría.
-- Aditiva: registrar_op() y el flujo del módulo de escritorio siguen funcionando.

-- ── Regla de aprobación por monto (por empresa) ─────────────────────────────────────────────
-- monto_aprobacion_admin: hasta ese total puede aprobar un 'aprobador'; por encima solo un 'admin'. null = sin tope.
alter table empresas add column monto_aprobacion_admin numeric(14,2) check (monto_aprobacion_admin is null or monto_aprobacion_admin >= 0);
alter table facturas add column aprobado_por uuid references auth.users(id);

create or replace function puede_aprobar(p_empresa uuid, p_monto numeric) returns boolean
language sql stable security definer set search_path = public as $$
  select es_admin() or exists (
    select 1 from usuarios_empresa ue join empresas e on e.id = ue.empresa_id
     where ue.auth_user_id = auth.uid() and ue.empresa_id = p_empresa and ue.activo
       and (ue.rol = 'admin' or (ue.rol = 'aprobador' and (e.monto_aprobacion_admin is null or p_monto <= e.monto_aprobacion_admin))))
$$;
revoke execute on function puede_aprobar(uuid, numeric) from public, anon;
grant  execute on function puede_aprobar(uuid, numeric) to authenticated;

-- facturas_guard: aprobar una factura exige poder aprobar ese monto
create or replace function facturas_guard() returns trigger
language plpgsql set search_path = public as $$
declare v_dias int;
begin
  if tg_op = 'INSERT' then
    select dias_pago into v_dias from proveedores where id = new.proveedor_id;
    if new.fecha_vencimiento is null then new.fecha_vencimiento := new.fecha_emision + coalesce(v_dias, 0); end if;
    if coalesce(current_setting('app.ingesta', true), '') = '1' then return new; end if;
    if new.creado_por is null then new.creado_por := auth.uid(); end if;
  end if;

  if current_user in ('postgres','service_role')
     or puede_empresa(new.empresa_id, array['admin','aprobador','operador']::rol_usuario[]) then
    if tg_op = 'UPDATE' and new.estado = 'aprobada' and old.estado <> 'aprobada' then
      -- Aprobar de verdad (no volver de 'programada' al anular una OP) exige poder aprobar ese monto
      if old.estado <> 'programada' then
        if not (current_user in ('postgres','service_role') or puede_aprobar(new.empresa_id, new.total)) then
          raise exception 'No tenés permiso para aprobar esta factura (por rol o por monto)' using errcode = '42501';
        end if;
        new.fecha_aprobacion := now(); new.aprobado_por := auth.uid();
      end if;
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
    new.fecha_aprobacion := null; new.fecha_pago := null; new.aprobado_por := null;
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
  new.fecha_aprobacion := old.fecha_aprobacion; new.fecha_pago := old.fecha_pago; new.aprobado_por := old.aprobado_por;
  new.detalle_impositivo := old.detalle_impositivo; new.exportada_bejerman := old.exportada_bejerman;
  new.origen := old.origen; new.confianza_ocr := old.confianza_ocr; new.duplicada_de := old.duplicada_de; new.creado_por := old.creado_por;
  new.fecha_vencimiento := new.fecha_emision + coalesce(v_dias, 0);
  return new;
end $$;

-- ── Órdenes de pago ─────────────────────────────────────────────────────────────────────────
-- Una OP = un proveedor + una empresa (ya lo exige el esquema). Estados: propuesta → aprobada → programada → pagada | anulada.
alter table ordenes_pago drop constraint ordenes_pago_estado_check;
alter table ordenes_pago add constraint ordenes_pago_estado_check
  check (estado in ('propuesta','emitida','aprobada','programada','pagada','anulada'));
alter table ordenes_pago
  add column moneda text not null default 'ARS',
  add column fecha_programada date,
  add column fecha_pago date,
  add column observaciones text,
  add column motivo_anulacion text,
  add column creado_por uuid references auth.users(id),
  add column aprobado_por uuid references auth.users(id),
  add column fecha_aprobacion timestamptz,
  add column created_at timestamptz not null default now(),
  add column updated_at timestamptz not null default now();
create index op_estado_idx on ordenes_pago (empresa_id, estado);

-- Una factura no puede estar en dos OP activas (al anular una OP, sus facturas quedan libres)
alter table op_facturas add column activa boolean not null default true;
create unique index op_facturas_una_activa on op_facturas (factura_id) where activa;
create trigger ordenes_pago_touch_trg before update on ordenes_pago for each row execute function facturas_touch();

-- ── Pagos ───────────────────────────────────────────────────────────────────────────────────
create table pagos (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references empresas(id),
  proveedor_id   uuid not null references proveedores(id),
  orden_pago_id  uuid not null references ordenes_pago(id),
  fecha_pago     date not null,
  monto          numeric(14,2) not null check (monto > 0),
  moneda         text not null default 'ARS',
  medio          text not null check (medio in ('transferencia','cheque','cheque_electronico','debito_automatico','efectivo','otro')),
  referencia     text,
  observaciones  text,
  creado_por     uuid references auth.users(id),
  created_at     timestamptz not null default now()
);
create index pagos_op_idx on pagos (orden_pago_id);
create index pagos_empresa_fecha_idx on pagos (empresa_id, fecha_pago);
alter table pagos enable row level security;
-- Solo lectura por RLS: los pagos se crean con registrar_pago()
create policy pagos_select on pagos for select to authenticated
  using (puede_empresa(empresa_id) or proveedor_id = mi_proveedor_id());

-- ── Auditoría de cambios de estado ──────────────────────────────────────────────────────────
create table logs_auditoria (
  id              bigint generated always as identity primary key,
  empresa_id      uuid references empresas(id),
  tabla           text not null,
  registro_id     uuid not null,
  accion          text not null,
  estado_anterior text,
  estado_nuevo    text,
  usuario         uuid,
  fecha           timestamptz not null default now(),
  detalle         jsonb
);
create index logs_registro_idx on logs_auditoria (tabla, registro_id);
create index logs_empresa_fecha_idx on logs_auditoria (empresa_id, fecha desc);
alter table logs_auditoria enable row level security;
create policy logs_select on logs_auditoria for select to authenticated
  using (puede_empresa(empresa_id, array['admin','direccion']::rol_usuario[]));

create or replace function auditar_estado() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into logs_auditoria (empresa_id, tabla, registro_id, accion, estado_nuevo, usuario, detalle)
    values (new.empresa_id, tg_table_name, new.id, 'alta', to_jsonb(new) ->> 'estado', auth.uid(), null);
  elsif to_jsonb(new) ->> 'estado' is distinct from to_jsonb(old) ->> 'estado' then
    insert into logs_auditoria (empresa_id, tabla, registro_id, accion, estado_anterior, estado_nuevo, usuario, detalle)
    values (new.empresa_id, tg_table_name, new.id, 'cambio_estado', to_jsonb(old) ->> 'estado', to_jsonb(new) ->> 'estado', auth.uid(),
            jsonb_build_object('motivo', to_jsonb(new) ->> 'motivo_anulacion'));
  end if;
  return new;
end $$;
revoke execute on function auditar_estado() from public, anon, authenticated;
create trigger ordenes_pago_audit_trg after insert or update on ordenes_pago for each row execute function auditar_estado();

create or replace function auditar_pago() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into logs_auditoria (empresa_id, tabla, registro_id, accion, usuario, detalle)
  values (new.empresa_id, 'pagos', new.id, 'alta', auth.uid(),
          jsonb_build_object('orden_pago_id', new.orden_pago_id, 'monto', new.monto, 'medio', new.medio));
  return new;
end $$;
revoke execute on function auditar_pago() from public, anon, authenticated;
create trigger pagos_audit_trg after insert on pagos for each row execute function auditar_pago();

-- ── Operaciones (atómicas; se autorizan adentro) ────────────────────────────────────────────
create or replace function crear_op(p_empresa uuid, p_proveedor uuid, p_facturas uuid[], p_fecha date default null, p_obs text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_total numeric; v_cant int; v_monedas int; v_op uuid; v_fecha date := coalesce(p_fecha, current_date);
begin
  if not puede_empresa(p_empresa, array['admin','aprobador','operador']::rol_usuario[]) then
    raise exception 'No tenés permiso para crear órdenes de pago de esta empresa' using errcode = '42501';
  end if;
  if p_facturas is null or cardinality(p_facturas) = 0 then raise exception 'Elegí al menos una factura'; end if;
  perform 1 from facturas where id = any(p_facturas) for update;
  select coalesce(sum(case when tipo_cbte = 'NC' then -total else total end), 0), count(distinct id), count(distinct moneda)
    into v_total, v_cant, v_monedas
    from facturas where id = any(p_facturas) and empresa_id = p_empresa and proveedor_id = p_proveedor and estado = 'aprobada';
  if v_cant = 0 or v_cant <> (select count(distinct x) from unnest(p_facturas) x) then
    raise exception 'Las facturas deben ser de la misma empresa y proveedor, y estar aprobadas';
  end if;
  if v_monedas > 1 then raise exception 'No se pueden mezclar monedas en una orden de pago'; end if;
  if exists (select 1 from op_facturas where factura_id = any(p_facturas) and activa) then
    raise exception 'Alguna de las facturas ya está en otra orden de pago activa';
  end if;
  if v_total <= 0 then raise exception 'El total de la OP debe ser mayor a cero (revisá las notas de crédito)'; end if;
  insert into ordenes_pago (empresa_id, proveedor_id, semana_pago, total, moneda, estado, fecha_programada, observaciones, creado_por)
  values (p_empresa, p_proveedor, to_char(v_fecha, 'IYYY-"W"IW'), v_total,
          (select moneda from facturas where id = p_facturas[1]), 'propuesta', p_fecha, nullif(trim(coalesce(p_obs,'')), ''), auth.uid())
  returning id into v_op;
  insert into op_facturas (op_id, factura_id) select v_op, x from (select distinct unnest(p_facturas) x) s;
  return v_op;
end $$;

create or replace function aprobar_op(p_op uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o ordenes_pago;
begin
  select * into o from ordenes_pago where id = p_op for update;
  if not found then raise exception 'No existe la orden de pago'; end if;
  if o.estado not in ('propuesta','emitida') then raise exception 'Solo se puede aprobar una OP propuesta (está %)', o.estado; end if;
  if not puede_aprobar(o.empresa_id, o.total) then
    raise exception 'No tenés permiso para aprobar una OP de este monto' using errcode = '42501';
  end if;
  update ordenes_pago set estado = 'aprobada', aprobado_por = auth.uid(), fecha_aprobacion = now() where id = p_op;
end $$;

create or replace function programar_op(p_op uuid, p_fecha date) returns void
language plpgsql security definer set search_path = public as $$
declare o ordenes_pago;
begin
  select * into o from ordenes_pago where id = p_op for update;
  if not found then raise exception 'No existe la orden de pago'; end if;
  if not puede_empresa(o.empresa_id, array['admin','aprobador','operador']::rol_usuario[]) then
    raise exception 'No tenés permiso sobre esta orden de pago' using errcode = '42501';
  end if;
  if o.estado <> 'aprobada' then raise exception 'Solo se puede programar una OP aprobada (está %)', o.estado; end if;
  if p_fecha is null then raise exception 'Falta la fecha de pago'; end if;
  update ordenes_pago set estado = 'programada', fecha_programada = p_fecha, semana_pago = to_char(p_fecha, 'IYYY-"W"IW') where id = p_op;
  update facturas set estado = 'programada', semana_pago = to_char(p_fecha, 'IYYY-"W"IW')
   where estado = 'aprobada' and id in (select factura_id from op_facturas where op_id = p_op and activa);
end $$;

create or replace function registrar_pago(p_op uuid, p_fecha date, p_monto numeric, p_medio text, p_ref text default null, p_obs text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o ordenes_pago; v_pagado numeric; v_id uuid; v_completa boolean;
begin
  select * into o from ordenes_pago where id = p_op for update;
  if not found then raise exception 'No existe la orden de pago'; end if;
  if not puede_empresa(o.empresa_id, array['admin','operador']::rol_usuario[]) then
    raise exception 'No tenés permiso para registrar pagos de esta empresa' using errcode = '42501';
  end if;
  if o.estado not in ('aprobada','programada') then raise exception 'La OP debe estar aprobada o programada para registrar un pago (está %)', o.estado; end if;
  if p_monto is null or p_monto <= 0 then raise exception 'El monto debe ser mayor a cero'; end if;
  if p_fecha is null or p_fecha > current_date + 1 then raise exception 'La fecha de pago no es válida'; end if;
  select coalesce(sum(monto), 0) into v_pagado from pagos where orden_pago_id = p_op;
  if v_pagado + p_monto > o.total then
    raise exception 'El pago excede el saldo de la OP (saldo %)', o.total - v_pagado;
  end if;
  insert into pagos (empresa_id, proveedor_id, orden_pago_id, fecha_pago, monto, moneda, medio, referencia, observaciones, creado_por)
  values (o.empresa_id, o.proveedor_id, p_op, p_fecha, p_monto, o.moneda, p_medio, nullif(trim(coalesce(p_ref,'')), ''), nullif(trim(coalesce(p_obs,'')), ''), auth.uid())
  returning id into v_id;
  v_completa := (v_pagado + p_monto >= o.total);
  if v_completa then
    update ordenes_pago set estado = 'pagada', fecha_pago = p_fecha where id = p_op;
    update facturas set estado = 'pagada', fecha_pago = p_fecha
     where id in (select factura_id from op_facturas where op_id = p_op and activa) and estado in ('aprobada','programada');
  end if;
  return jsonb_build_object('pago_id', v_id, 'pagada', v_completa, 'saldo', o.total - v_pagado - p_monto);
end $$;

create or replace function anular_op(p_op uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare o ordenes_pago;
begin
  select * into o from ordenes_pago where id = p_op for update;
  if not found then raise exception 'No existe la orden de pago'; end if;
  if not puede_empresa(o.empresa_id, array['admin','aprobador']::rol_usuario[]) then
    raise exception 'No tenés permiso para anular esta orden de pago' using errcode = '42501';
  end if;
  if o.estado in ('pagada','anulada') then raise exception 'No se puede anular una OP % ', o.estado; end if;
  if exists (select 1 from pagos where orden_pago_id = p_op) then raise exception 'La OP ya tiene pagos registrados'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escribí el motivo de la anulación'; end if;
  update ordenes_pago set estado = 'anulada', motivo_anulacion = trim(p_motivo) where id = p_op;
  update facturas set estado = 'aprobada' where estado = 'programada' and id in (select factura_id from op_facturas where op_id = p_op and activa);
  update op_facturas set activa = false where op_id = p_op;
end $$;

do $$ declare f text; begin
  foreach f in array array['crear_op(uuid,uuid,uuid[],date,text)','aprobar_op(uuid)','programar_op(uuid,date)','registrar_pago(uuid,date,numeric,text,text,text)','anular_op(uuid,text)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
