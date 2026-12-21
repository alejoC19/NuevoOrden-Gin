-- Fase 8: auditoría completa, alertas de vencimiento y cierre mensual por empresa.

-- ── Auditoría: facturas (estado) y cambios de configuración sensible ───────────────────────────
create trigger facturas_audit_trg after insert or update on facturas for each row execute function auditar_estado();

create or replace function auditar_config() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_old jsonb := to_jsonb(old); v_new jsonb := to_jsonb(new); v_cambios jsonb := '{}'::jsonb; k text; v_reg uuid; v_emp uuid;
begin
  for k in select jsonb_object_keys(v_new) loop
    if k in ('updated_at','created_at') then continue; end if;
    if v_old -> k is distinct from v_new -> k then v_cambios := v_cambios || jsonb_build_object(k, jsonb_build_object('antes', v_old -> k, 'despues', v_new -> k)); end if;
  end loop;
  if v_cambios = '{}'::jsonb then return new; end if;
  v_reg := coalesce((v_new ->> 'id')::uuid, (v_new ->> 'auth_user_id')::uuid);
  v_emp := coalesce((v_new ->> 'empresa_id')::uuid, case when tg_table_name = 'empresas' then (v_new ->> 'id')::uuid end);
  insert into logs_auditoria (empresa_id, tabla, registro_id, accion, usuario, detalle) values (v_emp, tg_table_name, v_reg, 'modificacion', auth.uid(), v_cambios);
  return new;
end $$;
revoke execute on function auditar_config() from public, anon, authenticated;
create trigger empresas_audit_trg after update on empresas for each row execute function auditar_config();
create trigger usuarios_empresa_audit_trg after update on usuarios_empresa for each row execute function auditar_config();
create trigger pagos_habituales_audit_trg after update on pagos_habituales for each row execute function auditar_config();

-- ── Alertas de vencimiento (las regenera el cron diario) ────────────────────────────────────────
create table alertas (
  id         uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id),
  tipo       text not null check (tipo in ('vencida','vence_7','vence_15','vence_30')),
  origen     text not null check (origen in ('factura','pago_programado')),
  ref_id     uuid not null,
  vence      date not null,
  monto      numeric(16,2) not null default 0,
  moneda     text not null default 'ARS',
  descripcion text,
  creada_at  timestamptz not null default now(),
  actualizada_at timestamptz not null default now(),
  unique (origen, ref_id)
);
create index alertas_empresa_idx on alertas (empresa_id, tipo);
alter table alertas enable row level security;
create policy alertas_select on alertas for select to authenticated using (puede_empresa(empresa_id, array['admin','direccion','aprobador','operador']::rol_usuario[]));

create or replace function generar_alertas(p_hoy date default null) returns int
language plpgsql security definer set search_path = public as $$
declare v_hoy date := coalesce(p_hoy, (now() at time zone 'America/Argentina/Buenos_Aires')::date); v_n int;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'Solo el sistema puede generar alertas.' using errcode = '42501'; end if;
  create temp table _a on commit drop as
    select f.empresa_id, 'factura'::text origen, f.id ref_id, f.fecha_vencimiento vence,
           case when f.tipo_cbte = 'NC' then -f.total else f.total end monto, f.moneda,
           ('Factura ' || f.tipo_cbte || ' ' || lpad(f.punto_venta::text, 4, '0') || '-' || lpad(f.numero::text, 8, '0') || ' · ' || p.razon_social) descripcion
      from facturas f join proveedores p on p.id = f.proveedor_id
     where f.estado in ('aprobada','programada') and f.fecha_vencimiento is not null and f.fecha_vencimiento <= v_hoy + 30
    union all
    select pp.empresa_id, 'pago_programado', pp.id, pp.fecha_vencimiento, pp.monto, pp.moneda,
           ('Pago habitual · ' || h.concepto || coalesce(' · ' || h.proveedor_nombre, ''))
      from pagos_programados pp join pagos_habituales h on h.id = pp.habitual_id
     where pp.estado = 'pendiente' and pp.fecha_vencimiento <= v_hoy + 30;
  insert into alertas (empresa_id, tipo, origen, ref_id, vence, monto, moneda, descripcion)
    select empresa_id, case when vence < v_hoy then 'vencida' when vence <= v_hoy + 7 then 'vence_7' when vence <= v_hoy + 15 then 'vence_15' else 'vence_30' end,
           origen, ref_id, vence, monto, moneda, descripcion from _a
    on conflict (origen, ref_id) do update set tipo = excluded.tipo, vence = excluded.vence, monto = excluded.monto, descripcion = excluded.descripcion, actualizada_at = now();
  delete from alertas a where not exists (select 1 from _a x where x.origen = a.origen and x.ref_id = a.ref_id);
  select count(*) into v_n from alertas;
  drop table _a;
  return v_n;
end $$;
revoke execute on function generar_alertas(date) from public, anon, authenticated;
grant execute on function generar_alertas(date) to service_role;

-- ── Cierre mensual por empresa ─────────────────────────────────────────────────────────────────
create table cierres_mensuales (
  empresa_id uuid not null references empresas(id),
  periodo    date not null check (extract(day from periodo) = 1),
  cerrado_at timestamptz not null default now(),
  cerrado_por uuid,
  resumen    jsonb not null default '{}'::jsonb,
  primary key (empresa_id, periodo)
);
alter table cierres_mensuales enable row level security;
create policy cierres_select on cierres_mensuales for select to authenticated using (puede_empresa(empresa_id, array['admin','direccion','aprobador','operador']::rol_usuario[]));

create or replace function cerrar_mes(p_empresa uuid, p_periodo date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_per date := date_trunc('month', p_periodo)::date; v_fin date := (date_trunc('month', p_periodo) + interval '1 month')::date;
        v_rev int; v_res jsonb;
begin
  if not puede_empresa(p_empresa, array['admin']::rol_usuario[]) then raise exception 'Solo un administrador cierra el mes.' using errcode = '42501'; end if;
  if v_per >= date_trunc('month', current_date)::date then raise exception 'Solo se cierran meses ya terminados.' using errcode = 'P0001'; end if;
  if exists (select 1 from cierres_mensuales where empresa_id = p_empresa and periodo = v_per) then raise exception 'El mes ya está cerrado.' using errcode = 'P0001'; end if;
  select count(*) into v_rev from facturas where empresa_id = p_empresa and fecha_emision >= v_per and fecha_emision < v_fin and estado in ('en_revision','subida','validada','observada');
  if v_rev > 0 then raise exception 'Hay % facturas del mes sin aprobar o en revisión. Resolvelas antes de cerrar.', v_rev using errcode = 'P0001'; end if;
  select jsonb_build_object(
    'facturas', (select count(*) from facturas where empresa_id = p_empresa and fecha_emision >= v_per and fecha_emision < v_fin and estado not in ('rechazada','duplicada','huerfana')),
    'total_ars', coalesce((select sum(case when tipo_cbte = 'NC' then -total else total end) from facturas where empresa_id = p_empresa and fecha_emision >= v_per and fecha_emision < v_fin and moneda = 'ARS' and estado not in ('rechazada','duplicada','huerfana')), 0),
    'total_usd', coalesce((select sum(case when tipo_cbte = 'NC' then -total else total end) from facturas where empresa_id = p_empresa and fecha_emision >= v_per and fecha_emision < v_fin and moneda = 'USD' and estado not in ('rechazada','duplicada','huerfana')), 0),
    'pagos_habituales_pendientes', (select count(*) from pagos_programados where empresa_id = p_empresa and periodo = v_per and estado = 'pendiente'),
    'pagos_habituales_pagados', (select count(*) from pagos_programados where empresa_id = p_empresa and periodo = v_per and estado = 'pagado')) into v_res;
  insert into cierres_mensuales (empresa_id, periodo, cerrado_por, resumen) values (p_empresa, v_per, auth.uid(), v_res);
  insert into logs_auditoria (empresa_id, tabla, registro_id, accion, usuario, detalle) values (p_empresa, 'cierres_mensuales', gen_random_uuid(), 'cierre_mes', auth.uid(), v_res || jsonb_build_object('periodo', v_per));
  return v_res;
end $$;

create or replace function reabrir_mes(p_empresa uuid, p_periodo date) returns void
language plpgsql security definer set search_path = public as $$
declare v_per date := date_trunc('month', p_periodo)::date;
begin
  if not puede_empresa(p_empresa, array['admin']::rol_usuario[]) then raise exception 'Solo un administrador reabre el mes.' using errcode = '42501'; end if;
  delete from cierres_mensuales where empresa_id = p_empresa and periodo = v_per;
  if not found then raise exception 'El mes no estaba cerrado.' using errcode = 'P0001'; end if;
  insert into logs_auditoria (empresa_id, tabla, registro_id, accion, usuario, detalle) values (p_empresa, 'cierres_mensuales', gen_random_uuid(), 'reapertura_mes', auth.uid(), jsonb_build_object('periodo', v_per));
end $$;
revoke execute on function cerrar_mes(uuid, date), reabrir_mes(uuid, date) from public, anon;
grant execute on function cerrar_mes(uuid, date), reabrir_mes(uuid, date) to authenticated;

-- Un mes cerrado no admite facturas nuevas con fecha de emisión dentro de ese mes.
create or replace function facturas_mes_cerrado() returns trigger language plpgsql as $$
begin
  if exists (select 1 from cierres_mensuales c where c.empresa_id = new.empresa_id and c.periodo = date_trunc('month', new.fecha_emision)::date) then
    raise exception 'El mes de esta factura ya está cerrado. Pedile a un administrador que lo reabra.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger facturas_mes_cerrado_trg before insert on facturas for each row execute function facturas_mes_cerrado();
