-- FASE 1: fundaciones multiempresa.
-- Aditiva y compatible con el código actual: es_admin() (JWT app_metadata.rol = 'admin') sigue siendo el
-- "superadmin" que ve todas las empresas (lo usa gestion_cc_compras). Los demás usuarios de back office
-- se asignan a empresas con usuarios_empresa y las políticas filtran por empresa_id.

create type rol_usuario as enum ('direccion','admin','aprobador','operador','proveedor');

-- ── Empresas: código de Bejerman y baja lógica ──────────────────────────────────────────────
alter table empresas
  add column codigo_bejerman text check (codigo_bejerman is null or trim(codigo_bejerman) <> ''),
  add column activa boolean not null default true,
  add column created_at timestamptz not null default now();
create unique index empresas_codigo_bejerman_uq on empresas (codigo_bejerman) where codigo_bejerman is not null;

-- ── Usuarios de back office por empresa ─────────────────────────────────────────────────────
-- (los proveedores siguen en usuarios_proveedor; el rol 'proveedor' del enum es solo informativo)
create table usuarios_empresa (
  auth_user_id uuid not null references auth.users(id) on delete cascade,
  empresa_id   uuid not null references empresas(id) on delete cascade,
  rol          rol_usuario not null check (rol <> 'proveedor'),
  activo       boolean not null default true,
  created_at   timestamptz not null default now(),
  primary key (auth_user_id, empresa_id)
);
create index ue_empresa_idx on usuarios_empresa (empresa_id);
alter table usuarios_empresa enable row level security;

-- Helpers (SECURITY DEFINER para no recursar en la RLS de usuarios_empresa)
create or replace function puede_empresa(p_empresa uuid, p_roles rol_usuario[] default null) returns boolean
language sql stable security definer set search_path = public as $$
  select es_admin() or exists (
    select 1 from usuarios_empresa ue
     where ue.auth_user_id = auth.uid() and ue.empresa_id = p_empresa and ue.activo
       and (p_roles is null or ue.rol = any (p_roles)))
$$;

-- ¿Tiene alguno de esos roles en CUALQUIER empresa? (catálogos globales: proveedores, configuración)
create or replace function tiene_rol(p_roles rol_usuario[] default null) returns boolean
language sql stable security definer set search_path = public as $$
  select es_admin() or exists (
    select 1 from usuarios_empresa ue
     where ue.auth_user_id = auth.uid() and ue.activo
       and (p_roles is null or ue.rol = any (p_roles)))
$$;

revoke execute on function puede_empresa(uuid, rol_usuario[]) from public, anon;
revoke execute on function tiene_rol(rol_usuario[])            from public, anon;
grant  execute on function puede_empresa(uuid, rol_usuario[]) to authenticated;
grant  execute on function tiene_rol(rol_usuario[])            to authenticated;

create policy ue_select on usuarios_empresa for select to authenticated
  using (auth_user_id = auth.uid() or puede_empresa(empresa_id, array['admin','direccion']::rol_usuario[]));
create policy ue_admin on usuarios_empresa for all to authenticated
  using (puede_empresa(empresa_id, array['admin']::rol_usuario[]))
  with check (puede_empresa(empresa_id, array['admin']::rol_usuario[]));

-- Los usuarios con JWT admin que ya existen quedan como admin de todas las empresas
insert into usuarios_empresa (auth_user_id, empresa_id, rol)
select u.id, e.id, 'admin' from auth.users u cross join empresas e
 where u.raw_app_meta_data ->> 'rol' = 'admin'
on conflict do nothing;

-- ── Proveedor ↔ empresa (el proveedor es global; esto dice a qué empresas le factura) ───────
create table proveedor_empresas (
  empresa_id   uuid not null references empresas(id) on delete cascade,
  proveedor_id uuid not null references proveedores(id) on delete cascade,
  activo       boolean not null default true,
  created_at   timestamptz not null default now(),
  primary key (empresa_id, proveedor_id)
);
create index pe_proveedor_idx on proveedor_empresas (proveedor_id);
alter table proveedor_empresas enable row level security;
insert into proveedor_empresas (empresa_id, proveedor_id)
  select empresa_id, proveedor_id from facturas
  union select empresa_id, proveedor_id from proveedor_codigos_bejerman
on conflict do nothing;

-- ── Centros de costo por empresa ────────────────────────────────────────────────────────────
create table centros_costo (
  id         uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  codigo     text not null check (trim(codigo) <> ''),
  nombre     text not null,
  activo     boolean not null default true,
  created_at timestamptz not null default now(),
  unique (empresa_id, codigo)
);
alter table centros_costo enable row level security;
insert into centros_costo (empresa_id, codigo, nombre)
  select distinct empresa_id, trim(centro_costo), trim(centro_costo) from facturas
   where centro_costo is not null and trim(centro_costo) <> ''
on conflict do nothing;

-- ── Pedidos (órdenes de compra) ─────────────────────────────────────────────────────────────
create table pedidos (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references empresas(id),
  proveedor_id    uuid not null references proveedores(id),
  centro_costo_id uuid references centros_costo(id),
  nro_pedido      text not null check (trim(nro_pedido) <> ''),
  descripcion     text,
  monto           numeric(14,2) check (monto is null or monto >= 0),
  moneda          text not null default 'ARS',
  estado          text not null default 'abierto' check (estado in ('abierto','cerrado','anulado')),
  creado_por      uuid references auth.users(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (empresa_id, nro_pedido)
);
create index pedidos_prov_idx on pedidos (proveedor_id);
alter table pedidos enable row level security;

-- ── Políticas de las tablas nuevas ──────────────────────────────────────────────────────────
create policy pe_select on proveedor_empresas for select to authenticated
  using (puede_empresa(empresa_id) or proveedor_id = mi_proveedor_id());
create policy pe_escritura on proveedor_empresas for all to authenticated
  using (puede_empresa(empresa_id, array['admin','operador']::rol_usuario[]))
  with check (puede_empresa(empresa_id, array['admin','operador']::rol_usuario[]));

create policy cc_select on centros_costo for select to authenticated using (puede_empresa(empresa_id));
create policy cc_escritura on centros_costo for all to authenticated
  using (puede_empresa(empresa_id, array['admin','operador']::rol_usuario[]))
  with check (puede_empresa(empresa_id, array['admin','operador']::rol_usuario[]));

create policy ped_select on pedidos for select to authenticated
  using (puede_empresa(empresa_id) or proveedor_id = mi_proveedor_id());
create policy ped_escritura on pedidos for all to authenticated
  using (puede_empresa(empresa_id, array['admin','aprobador','operador']::rol_usuario[]))
  with check (puede_empresa(empresa_id, array['admin','aprobador','operador']::rol_usuario[]));

-- ── RLS por empresa en las tablas existentes ────────────────────────────────────────────────
-- empresas: cada back office ve las suyas; los proveedores ven todas (eligen a quién facturan)
drop policy empresas_lectura on empresas;
create policy empresas_lectura on empresas for select to authenticated
  using (puede_empresa(id) or mi_proveedor_id() is not null);
create policy empresas_actualizar on empresas for update to authenticated
  using (puede_empresa(id, array['admin']::rol_usuario[]))
  with check (puede_empresa(id, array['admin']::rol_usuario[]));

-- facturas
drop policy fact_select on facturas;
drop policy fact_insert on facturas;
drop policy fact_update on facturas;
drop policy fact_delete on facturas;
create policy fact_select on facturas for select to authenticated
  using (puede_empresa(empresa_id) or proveedor_id = mi_proveedor_id());
create policy fact_insert on facturas for insert to authenticated
  with check (puede_empresa(empresa_id, array['admin','aprobador','operador']::rol_usuario[]) or proveedor_id = mi_proveedor_id());
create policy fact_update on facturas for update to authenticated
  using      (puede_empresa(empresa_id, array['admin','aprobador','operador']::rol_usuario[]) or (proveedor_id = mi_proveedor_id() and estado = 'observada'))
  with check (puede_empresa(empresa_id, array['admin','aprobador','operador']::rol_usuario[]) or proveedor_id = mi_proveedor_id());
create policy fact_delete on facturas for delete to authenticated
  using (puede_empresa(empresa_id, array['admin']::rol_usuario[]));

-- historial (lo escriben los triggers)
drop policy hist_select on historial_estados;
create policy hist_select on historial_estados for select to authenticated
  using (exists (select 1 from facturas f where f.id = factura_id
                  and (puede_empresa(f.empresa_id) or f.proveedor_id = mi_proveedor_id())));

-- órdenes de pago
drop policy op_select on ordenes_pago;
create policy op_select on ordenes_pago for select to authenticated
  using (puede_empresa(empresa_id) or proveedor_id = mi_proveedor_id());
drop policy op_admin on ordenes_pago;
create policy op_admin on ordenes_pago for all to authenticated
  using (puede_empresa(empresa_id, array['admin','operador']::rol_usuario[]))
  with check (puede_empresa(empresa_id, array['admin','operador']::rol_usuario[]));

drop policy opf_select on op_facturas;
create policy opf_select on op_facturas for select to authenticated
  using (exists (select 1 from ordenes_pago o where o.id = op_id
                  and (puede_empresa(o.empresa_id) or o.proveedor_id = mi_proveedor_id())));
drop policy opf_admin on op_facturas;
create policy opf_admin on op_facturas for all to authenticated
  using (exists (select 1 from ordenes_pago o where o.id = op_id and puede_empresa(o.empresa_id, array['admin','operador']::rol_usuario[])))
  with check (exists (select 1 from ordenes_pago o where o.id = op_id and puede_empresa(o.empresa_id, array['admin','operador']::rol_usuario[])));

-- códigos de Bejerman por empresa
drop policy pcb_admin on proveedor_codigos_bejerman;
create policy pcb_select on proveedor_codigos_bejerman for select to authenticated using (puede_empresa(empresa_id));
create policy pcb_admin on proveedor_codigos_bejerman for all to authenticated
  using (puede_empresa(empresa_id, array['admin','aprobador','operador']::rol_usuario[]))
  with check (puede_empresa(empresa_id, array['admin','aprobador','operador']::rol_usuario[]));

-- catálogos globales: los usuarios de back office de cualquier empresa leen proveedores; admin/operador los editan
drop policy prov_propio on proveedores;
create policy prov_propio on proveedores for select to authenticated
  using (id = mi_proveedor_id() or tiene_rol());
drop policy prov_admin on proveedores;
create policy prov_admin on proveedores for all to authenticated
  using (tiene_rol(array['admin','operador']::rol_usuario[]))
  with check (tiene_rol(array['admin','operador']::rol_usuario[]));

drop policy up_propio on usuarios_proveedor;
create policy up_propio on usuarios_proveedor for select to authenticated
  using (auth_user_id = auth.uid() or tiene_rol());
drop policy up_admin on usuarios_proveedor;
create policy up_admin on usuarios_proveedor for all to authenticated
  using (tiene_rol(array['admin','operador']::rol_usuario[]))
  with check (tiene_rol(array['admin','operador']::rol_usuario[]));

drop policy conf_admin on configuracion;
create policy conf_admin on configuracion for all to authenticated
  using (tiene_rol(array['admin']::rol_usuario[])) with check (tiene_rol(array['admin']::rol_usuario[]));

-- ── facturas_guard: el bypass ahora es "back office de ESA empresa" ─────────────────────────
create or replace function facturas_guard() returns trigger
language plpgsql set search_path = public as $$
begin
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

-- ── registrar_op: admin u operador de la empresa ────────────────────────────────────────────
create or replace function registrar_op(p_empresa uuid, p_proveedor uuid, p_semana text, p_nro text, p_fecha date, p_facturas uuid[])
returns uuid language plpgsql security invoker set search_path = public as $$
declare v_total numeric; v_cant int; v_op uuid;
begin
  if not puede_empresa(p_empresa, array['admin','operador']::rol_usuario[]) then
    raise exception 'Solo el back office de la empresa puede registrar órdenes de pago';
  end if;
  if coalesce(trim(p_nro), '') = '' then raise exception 'Falta el número de OP de Bejerman'; end if;
  select coalesce(sum(case when tipo_cbte = 'NC' then -total else total end), 0), count(*)
    into v_total, v_cant
    from facturas
   where id = any(p_facturas) and empresa_id = p_empresa and proveedor_id = p_proveedor
     and estado in ('aprobada', 'programada');
  if v_cant = 0 or v_cant <> cardinality(p_facturas) then
    raise exception 'Las facturas deben ser de la misma empresa y proveedor, y estar aprobadas o programadas';
  end if;
  if v_total <= 0 then raise exception 'El total de la OP debe ser mayor a cero (revisá las notas de crédito)'; end if;
  insert into ordenes_pago (empresa_id, proveedor_id, semana_pago, total, estado, nro_op_bejerman)
    values (p_empresa, p_proveedor, p_semana, v_total, 'pagada', trim(p_nro)) returning id into v_op;
  insert into op_facturas (op_id, factura_id) select v_op, unnest(p_facturas);
  update facturas set estado = 'pagada', fecha_pago = p_fecha where id = any(p_facturas);
  return v_op;
end $$;

-- ── Storage: el back office de la empresa de la factura ve su PDF y puede subir ─────────────
drop policy fact_obj_select on storage.objects;
create policy fact_obj_select on storage.objects for select to authenticated
  using (bucket_id = 'facturas' and (
    (storage.foldername(name))[1] = mi_proveedor_id()::text
    or exists (select 1 from facturas f where f.pdf_path = storage.objects.name and puede_empresa(f.empresa_id))));
drop policy fact_obj_insert on storage.objects;
create policy fact_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'facturas' and (
    (storage.foldername(name))[1] = mi_proveedor_id()::text
    or tiene_rol(array['admin','aprobador','operador']::rol_usuario[])));
