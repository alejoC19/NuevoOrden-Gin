-- Mails de remitentes conocidos por proveedor (pista para el correo entrante; NO identifica la factura: eso lo hace el CUIT).
create table if not exists remitentes_proveedor (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  proveedor_nombre text not null,
  proveedor_id uuid references proveedores(id) on delete set null,
  confirmado boolean not null default false,
  fuente text not null default 'manual',
  created_at timestamptz not null default now(),
  constraint remitentes_email_minus check (email = lower(email))
);
create unique index if not exists remitentes_email_uk on remitentes_proveedor (email);
alter table remitentes_proveedor enable row level security;
create policy remitentes_select on remitentes_proveedor for select to authenticated using (tiene_rol());
create policy remitentes_admin on remitentes_proveedor for all to authenticated using (es_admin()) with check (es_admin());
