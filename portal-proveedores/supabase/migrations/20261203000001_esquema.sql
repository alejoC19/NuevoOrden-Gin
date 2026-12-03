-- Portal de proveedores + Compras: esquema base
create extension if not exists pgcrypto;

create type estado_factura as enum
  ('subida','validada','observada','rechazada','aprobada','programada','pagada');
create type tipo_cbte as enum ('A','B','C','M','NC','ND');

create table empresas (
  id      uuid primary key default gen_random_uuid(),
  nombre  text not null unique,
  cuit    text unique check (cuit is null or cuit ~ '^[0-9]{11}$')  -- null = pendiente de cargar
);

create table proveedores (
  id                   uuid primary key default gen_random_uuid(),
  cuit                 text not null unique check (cuit ~ '^[0-9]{11}$'),
  razon_social         text not null,
  email                text not null,
  condicion_iva        text,
  activo               boolean not null default true,
  concepto_default     text,
  centro_costo_default text
);

-- Un usuario de Auth por proveedor
create table usuarios_proveedor (
  auth_user_id uuid primary key references auth.users(id) on delete cascade,
  proveedor_id uuid not null unique references proveedores(id)
);

create table facturas (
  id                    uuid primary key default gen_random_uuid(),
  proveedor_id          uuid not null references proveedores(id),
  empresa_id            uuid not null references empresas(id),
  tipo_cbte             tipo_cbte not null,
  punto_venta           integer not null check (punto_venta > 0),
  numero                bigint  not null check (numero > 0),
  fecha_emision         date    not null check (fecha_emision <= current_date),
  cae                   text,
  cae_vto               date,
  neto                  numeric(14,2) not null default 0,
  iva                   numeric(14,2) not null default 0,
  percepciones          numeric(14,2) not null default 0,
  otros_tributos        numeric(14,2) not null default 0,
  total                 numeric(14,2) not null,
  moneda                text not null default 'ARS',
  nro_orden_compra      text,
  observaciones_proveedor text,
  pdf_path              text not null,
  hash_pdf              text not null,
  estado                estado_factura not null default 'subida',
  motivo_observacion    text,
  semana_carga          text check (semana_carga ~ '^\d{4}-W\d{2}$'),
  semana_pago           text check (semana_pago  ~ '^\d{4}-W\d{2}$'),
  concepto              text,
  centro_costo          text,
  descargada_local      boolean not null default false,
  ruta_local            text,
  fecha_subida          timestamptz not null default now(),
  fecha_aprobacion      timestamptz,
  fecha_pago            date,
  -- Las notas de crédito pueden ser negativas en el ERP, pero el portal las sube en positivo.
  constraint facturas_total_positivo check (total > 0),
  constraint facturas_unica unique (proveedor_id, tipo_cbte, punto_venta, numero)
);
-- Mismo PDF dos veces para un proveedor (salvo que la anterior haya sido rechazada)
create unique index facturas_hash_unico on facturas (proveedor_id, hash_pdf) where estado <> 'rechazada';
create index facturas_estado_idx  on facturas (estado);
create index facturas_semana_idx  on facturas (empresa_id, semana_pago);
create index facturas_empresa_idx on facturas (empresa_id);

create table historial_estados (
  id              bigint generated always as identity primary key,
  factura_id      uuid not null references facturas(id) on delete cascade,
  estado_anterior estado_factura,
  estado_nuevo    estado_factura not null,
  usuario         uuid,
  fecha           timestamptz not null default now(),
  comentario      text
);

create index historial_factura_idx on historial_estados (factura_id);

create table ordenes_pago (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references empresas(id),
  proveedor_id    uuid not null references proveedores(id),
  semana_pago     text not null check (semana_pago ~ '^\d{4}-W\d{2}$'),
  total           numeric(14,2) not null check (total >= 0),
  estado          text not null default 'propuesta' check (estado in ('propuesta','emitida','pagada')),
  nro_op_bejerman text
);

create index op_empresa_idx on ordenes_pago (empresa_id);
create index op_prov_idx on ordenes_pago (proveedor_id);

create table op_facturas (
  op_id      uuid not null references ordenes_pago(id) on delete cascade,
  factura_id uuid not null references facturas(id),
  primary key (op_id, factura_id)
);

-- Parámetros editables (ej. tolerancia de redondeo de la validación de totales)
create index opf_factura_idx on op_facturas (factura_id);

create table configuracion (
  clave text primary key,
  valor text not null
);
insert into configuracion values ('tolerancia_redondeo', '1.00');
