alter table empresas           enable row level security;
alter table proveedores        enable row level security;
alter table usuarios_proveedor enable row level security;
alter table facturas           enable row level security;
alter table historial_estados  enable row level security;
alter table ordenes_pago       enable row level security;
alter table op_facturas        enable row level security;
alter table configuracion      enable row level security;

-- Catálogos: los proveedores logueados ven las empresas (para elegir) y su propia ficha
create policy empresas_lectura on empresas for select to authenticated using (true);
create policy empresas_admin   on empresas for all    to authenticated using (es_admin()) with check (es_admin());

create policy prov_propio on proveedores for select to authenticated
  using (es_admin() or id = mi_proveedor_id());
create policy prov_admin  on proveedores for all to authenticated
  using (es_admin()) with check (es_admin());

create policy up_propio on usuarios_proveedor for select to authenticated
  using (es_admin() or auth_user_id = auth.uid());
create policy up_admin  on usuarios_proveedor for all to authenticated
  using (es_admin()) with check (es_admin());

-- Facturas
create policy fact_select on facturas for select to authenticated
  using (es_admin() or proveedor_id = mi_proveedor_id());
create policy fact_insert on facturas for insert to authenticated
  with check (es_admin() or proveedor_id = mi_proveedor_id());
create policy fact_update on facturas for update to authenticated
  using      (es_admin() or (proveedor_id = mi_proveedor_id() and estado = 'observada'))
  with check (es_admin() or proveedor_id = mi_proveedor_id());
create policy fact_delete on facturas for delete to authenticated using (es_admin());

create policy hist_select on historial_estados for select to authenticated
  using (es_admin() or exists (select 1 from facturas f
         where f.id = factura_id and f.proveedor_id = mi_proveedor_id()));
create policy hist_admin on historial_estados for all to authenticated
  using (es_admin()) with check (es_admin());

create policy op_select on ordenes_pago for select to authenticated
  using (es_admin() or proveedor_id = mi_proveedor_id());
create policy op_admin on ordenes_pago for all to authenticated
  using (es_admin()) with check (es_admin());

create policy opf_select on op_facturas for select to authenticated
  using (es_admin() or exists (select 1 from ordenes_pago o
         where o.id = op_id and o.proveedor_id = mi_proveedor_id()));
create policy opf_admin on op_facturas for all to authenticated
  using (es_admin()) with check (es_admin());

create policy conf_lectura on configuracion for select to authenticated using (true);
create policy conf_admin   on configuracion for all    to authenticated using (es_admin()) with check (es_admin());

-- Storage: bucket privado, solo PDF, máx. 5 MB. Ruta: {proveedor_id}/{archivo}.pdf
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('facturas', 'facturas', false, 5242880, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 5242880,
  allowed_mime_types = array['application/pdf'];

create policy fact_obj_select on storage.objects for select to authenticated
  using (bucket_id = 'facturas' and (es_admin() or (storage.foldername(name))[1] = mi_proveedor_id()::text));
create policy fact_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'facturas' and (es_admin() or (storage.foldername(name))[1] = mi_proveedor_id()::text));
create policy fact_obj_admin_upd on storage.objects for update to authenticated
  using (bucket_id = 'facturas' and es_admin());
create policy fact_obj_admin_del on storage.objects for delete to authenticated
  using (bucket_id = 'facturas' and es_admin());
