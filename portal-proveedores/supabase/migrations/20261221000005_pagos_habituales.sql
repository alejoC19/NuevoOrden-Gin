-- Fase 5: Pagos habituales (catálogo de pagos recurrentes) y pagos programados (uno por habitual y período).
-- Un pago programado tiene como máximo UNA factura; una factura se asocia como máximo a un pago programado.
create table pagos_habituales (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null references empresas(id),
  concepto         text not null,
  detalle          text,
  proveedor_nombre text,
  proveedor_id     uuid references proveedores(id),
  centro_costo     text,                 -- columna "Playas" del Excel (sede/local)
  banco            text,
  medio_pago       text,                 -- columna "Tipo" del Excel
  monto_estimado   numeric(16,2) not null default 0 check (monto_estimado >= 0),
  moneda           text not null default 'ARS' check (moneda in ('ARS','USD')),
  dia_vencimiento  int  not null check (dia_vencimiento between 1 and 31),
  periodicidad     text not null default 'mensual' check (periodicidad in ('mensual','bimestral','trimestral','semestral','anual')),
  mes_base         int  check (mes_base between 1 and 12),   -- mes de referencia para periodicidades > mensual
  requiere_factura boolean not null default true,
  activo           boolean not null default true,
  observaciones    text,
  empresa_confirmada boolean not null default false,          -- la carga inicial asigna una empresa provisoria
  revisar          boolean not null default false,
  nota_revision    text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (periodicidad = 'mensual' or mes_base is not null)
);
create index pagos_habituales_empresa_idx on pagos_habituales (empresa_id, activo);

create table pagos_programados (
  id             uuid primary key default gen_random_uuid(),
  habitual_id    uuid not null references pagos_habituales(id),
  empresa_id     uuid not null references empresas(id),
  periodo        date not null check (extract(day from periodo) = 1),   -- primer día del mes
  fecha_vencimiento date not null,
  monto          numeric(16,2) not null default 0,
  moneda         text not null default 'ARS',
  estado         text not null default 'pendiente' check (estado in ('pendiente','pagado','omitido')),
  factura_id     uuid references facturas(id),
  fecha_pago     date,
  monto_pagado   numeric(16,2),
  observaciones  text,
  creado_por     uuid,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (habitual_id, periodo)
);
create unique index pagos_programados_factura_unica on pagos_programados (factura_id) where factura_id is not null;
create index pagos_programados_empresa_periodo_idx on pagos_programados (empresa_id, periodo, estado);

create trigger pagos_habituales_touch before update on pagos_habituales for each row execute function facturas_touch();
create trigger pagos_programados_touch before update on pagos_programados for each row execute function facturas_touch();
create trigger pagos_programados_audit_trg after insert or update on pagos_programados for each row execute function auditar_estado();

-- La factura asignada debe ser de la misma empresa que el pago.
create or replace function pagos_programados_guard() returns trigger language plpgsql as $$
begin
  if new.factura_id is not null and not exists (select 1 from facturas f where f.id = new.factura_id and f.empresa_id = new.empresa_id) then
    raise exception 'La factura pertenece a otra empresa.' using errcode = 'P0001';
  end if;
  if new.estado = 'pagado' and new.fecha_pago is null then new.fecha_pago := current_date; end if;
  return new;
end $$;
create trigger pagos_programados_guard_trg before insert or update on pagos_programados for each row execute function pagos_programados_guard();

alter table pagos_habituales enable row level security;
alter table pagos_programados enable row level security;
create policy ph_select on pagos_habituales for select to authenticated using (puede_empresa(empresa_id, array['admin','direccion','aprobador','operador']::rol_usuario[]));
create policy ph_write  on pagos_habituales for all to authenticated
  using (puede_empresa(empresa_id, array['admin','operador']::rol_usuario[])) with check (puede_empresa(empresa_id, array['admin','operador']::rol_usuario[]));
create policy pp_select on pagos_programados for select to authenticated using (puede_empresa(empresa_id, array['admin','direccion','aprobador','operador']::rol_usuario[]));
create policy pp_update on pagos_programados for update to authenticated
  using (puede_empresa(empresa_id, array['admin','aprobador','operador']::rol_usuario[])) with check (puede_empresa(empresa_id, array['admin','aprobador','operador']::rol_usuario[]));

-- Genera los pagos programados de un mes (idempotente). Lo llama el cron del día 1 (service_role) o un usuario operador/admin.
create or replace function generar_pagos_mes(p_periodo date, p_empresa uuid default null) returns int
language plpgsql security definer set search_path = public as $$
declare v_per date := date_trunc('month', p_periodo)::date; v_n int := 0; h record; v_dia int; v_fin int; v_ok boolean; v_rol text := coalesce(auth.role(), 'service_role');
begin
  for h in select * from pagos_habituales where activo and (p_empresa is null or empresa_id = p_empresa) loop
    if v_rol <> 'service_role' and not puede_empresa(h.empresa_id, array['admin','operador']::rol_usuario[]) then continue; end if;
    v_ok := case h.periodicidad
      when 'mensual' then true
      when 'bimestral' then mod(extract(month from v_per)::int - h.mes_base + 12, 2) = 0
      when 'trimestral' then mod(extract(month from v_per)::int - h.mes_base + 12, 3) = 0
      when 'semestral' then mod(extract(month from v_per)::int - h.mes_base + 12, 6) = 0
      else extract(month from v_per)::int = h.mes_base end;
    if not v_ok then continue; end if;
    v_fin := extract(day from (v_per + interval '1 month - 1 day'))::int;
    v_dia := least(h.dia_vencimiento, v_fin);
    insert into pagos_programados (habitual_id, empresa_id, periodo, fecha_vencimiento, monto, moneda, creado_por)
    values (h.id, h.empresa_id, v_per, v_per + (v_dia - 1), h.monto_estimado, h.moneda, auth.uid())
    on conflict (habitual_id, periodo) do nothing;
    if found then v_n := v_n + 1; end if;
  end loop;
  return v_n;
end $$;
revoke execute on function generar_pagos_mes(date, uuid) from public, anon;
grant execute on function generar_pagos_mes(date, uuid) to authenticated, service_role;
