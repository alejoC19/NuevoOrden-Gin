-- Fase 6: vínculo factura ↔ pago programado. Correr con `supabase test db`.
begin;
select plan(2);
select has_function('public', 'vincular_factura_pago', array['uuid','uuid'], 'existe vincular_factura_pago');
select has_function('public', 'desvincular_factura_pago', array['uuid'], 'existe desvincular_factura_pago');
select * from finish();
rollback;
