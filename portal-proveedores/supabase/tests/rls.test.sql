-- Tests RLS (pgTAP). Correr con: supabase test db
begin;
select plan(16);

-- Usuarios simulados
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111','p1@test'),
  ('22222222-2222-2222-2222-222222222222','p2@test'),
  ('99999999-9999-9999-9999-999999999999','admin@test');
insert into empresas (id, nombre, cuit) values ('eeeeeeee-0000-0000-0000-000000000001','Emp Test','30708039442');
insert into proveedores (id, cuit, razon_social, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001','30111111118','P1','p1@test'),
  ('aaaaaaaa-0000-0000-0000-000000000002','30222222229','P2','p2@test');
insert into usuarios_proveedor values
  ('11111111-1111-1111-1111-111111111111','aaaaaaaa-0000-0000-0000-000000000001'),
  ('22222222-2222-2222-2222-222222222222','aaaaaaaa-0000-0000-0000-000000000002');
insert into facturas (id, proveedor_id, empresa_id, tipo_cbte, punto_venta, numero, fecha_emision, total, pdf_path, hash_pdf, estado)
values ('ffffffff-0000-0000-0000-000000000002','aaaaaaaa-0000-0000-0000-000000000002','eeeeeeee-0000-0000-0000-000000000001','A',1,1,current_date,100,'aaaaaaaa-0000-0000-0000-000000000002/1.pdf','h2','aprobada');

-- Proveedor 1
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated","app_metadata":{}}',true);

select is((select count(*)::int from facturas), 0, 'P1 no ve facturas de P2');
select is((select count(*)::int from proveedores), 1, 'P1 solo ve su propia ficha');

select lives_ok($$insert into facturas (proveedor_id, empresa_id, tipo_cbte, punto_venta, numero, fecha_emision, total, pdf_path, hash_pdf, estado, concepto)
  values ('aaaaaaaa-0000-0000-0000-000000000001','eeeeeeee-0000-0000-0000-000000000001','A',1,10,current_date,121,'aaaaaaaa-0000-0000-0000-000000000001/10.pdf','h1','aprobada','Hackeo')$$,
  'P1 puede crear su factura');
select is((select estado::text from facturas where numero = 10), 'subida', 'El estado se fuerza a subida y se ignoran campos de back office');
select is((select concepto from facturas where numero = 10), null, 'El proveedor no puede setear concepto');
select throws_ok($$insert into facturas (proveedor_id, empresa_id, tipo_cbte, punto_venta, numero, fecha_emision, total, pdf_path, hash_pdf)
  values ('aaaaaaaa-0000-0000-0000-000000000002','eeeeeeee-0000-0000-0000-000000000001','A',1,11,current_date,1,'x','h3')$$,
  '42501', null, 'P1 no puede crear facturas a nombre de P2');
select throws_ok($$insert into facturas (proveedor_id, empresa_id, tipo_cbte, punto_venta, numero, fecha_emision, total, pdf_path, hash_pdf)
  values ('aaaaaaaa-0000-0000-0000-000000000001','eeeeeeee-0000-0000-0000-000000000001','A',1,10,current_date,121,'y','h4')$$,
  '23505', null, 'Factura duplicada rechazada');

-- Admin
select set_config('request.jwt.claims','{"sub":"99999999-9999-9999-9999-999999999999","role":"authenticated","app_metadata":{"rol":"admin"}}',true);
select is((select count(*)::int from facturas), 2, 'Admin ve todas las facturas');
select is((select count(*)::int from historial_estados), 2, 'Cada alta quedó en el historial');


-- ── Fase 1: multiempresa ────────────────────────────────────────────────────────────────
reset role;
insert into auth.users (id, email) values
  ('44444444-4444-4444-4444-444444444444','op_a@test'),
  ('55555555-5555-5555-5555-555555555555','dir_a@test');
insert into empresas (id, nombre, cuit) values ('eeeeeeee-0000-0000-0000-000000000002','Emp B','30687104133');
insert into usuarios_empresa (auth_user_id, empresa_id, rol) values
  ('44444444-4444-4444-4444-444444444444','eeeeeeee-0000-0000-0000-000000000001','operador'),
  ('55555555-5555-5555-5555-555555555555','eeeeeeee-0000-0000-0000-000000000001','direccion');
insert into facturas (id, proveedor_id, empresa_id, tipo_cbte, punto_venta, numero, fecha_emision, total, pdf_path, hash_pdf, estado)
values ('ffffffff-0000-0000-0000-000000000003','aaaaaaaa-0000-0000-0000-000000000001','eeeeeeee-0000-0000-0000-000000000002','A',1,3,current_date,50,'aaaaaaaa-0000-0000-0000-000000000001/3.pdf','h5','aprobada');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated","app_metadata":{}}',true);
select is((select count(*)::int from facturas where empresa_id='eeeeeeee-0000-0000-0000-000000000001'), 2, 'Operador de A ve las facturas de A');
select is((select count(*)::int from facturas where empresa_id='eeeeeeee-0000-0000-0000-000000000002'), 0, 'Operador de A NO ve las de B');
select is((select count(*)::int from empresas), 1, 'Operador de A solo ve su empresa');

select set_config('request.jwt.claims','{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated","app_metadata":{}}',true);
select is((select count(*)::int from facturas where empresa_id='eeeeeeee-0000-0000-0000-000000000001'), 2, 'Dirección ve las facturas de A');
update facturas set concepto = 'X' where empresa_id = 'eeeeeeee-0000-0000-0000-000000000001';
reset role;
select is((select count(*)::int from facturas where concepto = 'X'), 0, 'Dirección no puede modificar facturas');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated","app_metadata":{}}',true);
select is((select count(*)::int from usuarios_empresa), 0, 'Un proveedor no ve usuarios_empresa');
select is((select count(*)::int from centros_costo), 0, 'Un proveedor no ve centros de costo');

select * from finish();
rollback;
