-- Tests de ingestar_factura() (pgTAP). Correr con: supabase test db
begin;
select plan(7);

insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111','p1@test'), ('22222222-2222-2222-2222-222222222222','p2@test');
insert into empresas (id, nombre, cuit) values ('eeeeeeee-0000-0000-0000-000000000001','Emp Test','30708039442');
insert into proveedores (id, cuit, razon_social, email, dias_pago) values
  ('aaaaaaaa-0000-0000-0000-000000000001','30111111118','P1','p1@test',30),
  ('aaaaaaaa-0000-0000-0000-000000000002','30222222229','P2','p2@test',0);
insert into usuarios_proveedor values
  ('11111111-1111-1111-1111-111111111111','aaaaaaaa-0000-0000-0000-000000000001'),
  ('22222222-2222-2222-2222-222222222222','aaaaaaaa-0000-0000-0000-000000000002');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated","app_metadata":{}}',true);

create temp table _r (paso text, r jsonb);
grant all on _r to authenticated;
insert into _r select 'nueva', ingestar_factura('{"empresa_id":"eeeeeeee-0000-0000-0000-000000000001","proveedor_id":"aaaaaaaa-0000-0000-0000-000000000001","tipo_cbte":"A","letra":"A","punto_venta":1,"numero":100,"fecha_emision":"2026-12-01","total":121,"pdf_path":"p/1.pdf","hash_pdf":"h1","cuit_emisor":"30111111118"}');
insert into _r select 'mismo_numero', ingestar_factura('{"empresa_id":"eeeeeeee-0000-0000-0000-000000000001","proveedor_id":"aaaaaaaa-0000-0000-0000-000000000001","tipo_cbte":"A","letra":"A","punto_venta":1,"numero":100,"fecha_emision":"2026-12-01","total":121,"pdf_path":"p/2.pdf","hash_pdf":"h2","cuit_emisor":"30111111118"}');
insert into _r select 'mismo_hash', ingestar_factura('{"empresa_id":"eeeeeeee-0000-0000-0000-000000000001","proveedor_id":"aaaaaaaa-0000-0000-0000-000000000001","tipo_cbte":"A","letra":"A","punto_venta":1,"numero":101,"fecha_emision":"2026-12-02","total":50,"pdf_path":"p/3.pdf","hash_pdf":"h1","cuit_emisor":"30111111118"}');
insert into _r select 'posible', ingestar_factura('{"empresa_id":"eeeeeeee-0000-0000-0000-000000000001","proveedor_id":"aaaaaaaa-0000-0000-0000-000000000001","tipo_cbte":"A","letra":"A","punto_venta":1,"numero":102,"fecha_emision":"2026-12-01","total":121,"pdf_path":"p/4.pdf","hash_pdf":"h4","cuit_emisor":"30111111118"}');
insert into _r select 'baja_confianza', ingestar_factura('{"empresa_id":"eeeeeeee-0000-0000-0000-000000000001","proveedor_id":"aaaaaaaa-0000-0000-0000-000000000001","tipo_cbte":"A","letra":"A","punto_venta":1,"numero":103,"fecha_emision":"2026-12-03","total":10,"pdf_path":"p/5.pdf","hash_pdf":"h5","cuit_emisor":"30111111118","confianza_ocr":85}');

select is((select r->>'estado' from _r where paso='nueva'), 'subida', 'Factura completa y única queda recibida (subida)');
select is((select r->>'estado' from _r where paso='mismo_numero'), 'duplicada', 'Mismo comprobante → duplicada');
select is((select r->>'estado' from _r where paso='mismo_hash'), 'duplicada', 'Mismo archivo → duplicada');
select is((select r->>'estado' from _r where paso='posible'), 'en_revision', 'Mismo importe y fecha → en_revision');
select is((select r->>'estado' from _r where paso='baja_confianza'), 'en_revision', 'Confianza < 90 → en_revision');
select is((select fecha_vencimiento from facturas where numero=100 and estado='subida'), '2026-12-31'::date, 'fecha_vencimiento = emisión + dias_pago');
select throws_ok($$select ingestar_factura('{"empresa_id":"eeeeeeee-0000-0000-0000-000000000001","proveedor_id":"aaaaaaaa-0000-0000-0000-000000000002","tipo_cbte":"A","letra":"A","punto_venta":1,"numero":1,"fecha_emision":"2026-12-01","total":1,"pdf_path":"x","hash_pdf":"hx"}')$$, '42501', null, 'Un proveedor no puede ingestar a nombre de otro');

select * from finish();
rollback;
