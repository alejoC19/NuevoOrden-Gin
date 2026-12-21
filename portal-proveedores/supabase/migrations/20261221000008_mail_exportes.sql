-- Fase 7: correo entrante, sistema contable por empresa y reportes mensuales.
alter table empresas add column email_ingreso text;                       -- casilla que recibe las facturas por mail (una por empresa)
create unique index empresas_email_ingreso_uk on empresas (lower(email_ingreso)) where email_ingreso is not null;
alter table empresas add column sistema_contable text not null default 'bejerman' check (sistema_contable in ('bejerman','generico'));

-- Bandeja de correos: todo mail que llega queda registrado; los que no se pudieron ingresar solos esperan a una persona.
create table correos_entrantes (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid references empresas(id),
  remitente   text,
  destinatario text,
  asunto      text,
  recibido_at timestamptz not null default now(),
  estado      text not null default 'pendiente' check (estado in ('pendiente','ingresado','descartado')),
  motivo      text,
  factura_id  uuid references facturas(id),
  adjuntos    jsonb not null default '[]'::jsonb,                        -- [{nombre, path, tipo}]
  resuelto_por uuid,
  updated_at  timestamptz not null default now()
);
create index correos_estado_idx on correos_entrantes (estado, recibido_at desc);
create trigger correos_touch before update on correos_entrantes for each row execute function facturas_touch();
alter table correos_entrantes enable row level security;
create policy ce_select on correos_entrantes for select to authenticated
  using (empresa_id is null and tiene_rol(array['admin','operador','aprobador']::rol_usuario[])
         or puede_empresa(empresa_id, array['admin','direccion','aprobador','operador']::rol_usuario[]));
create policy ce_update on correos_entrantes for update to authenticated
  using (empresa_id is null and tiene_rol(array['admin','operador']::rol_usuario[])
         or puede_empresa(empresa_id, array['admin','aprobador','operador']::rol_usuario[]))
  with check (true);

-- Reportes mensuales por empresa: primera carpeta = empresa_id.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('reportes', 'reportes', false, 10485760, array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do nothing;
create policy reportes_select on storage.objects for select to authenticated
  using (bucket_id = 'reportes' and puede_empresa(((storage.foldername(name))[1])::uuid, array['admin','direccion','aprobador','operador']::rol_usuario[]));
create policy reportes_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'reportes' and puede_empresa(((storage.foldername(name))[1])::uuid, array['admin','aprobador','operador']::rol_usuario[]));
create policy reportes_update on storage.objects for update to authenticated
  using (bucket_id = 'reportes' and puede_empresa(((storage.foldername(name))[1])::uuid, array['admin','aprobador','operador']::rol_usuario[]));
