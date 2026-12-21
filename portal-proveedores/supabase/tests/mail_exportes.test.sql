-- Fase 7: correos entrantes, sistema contable y reportes. Correr con `supabase test db`.
begin;
select plan(4);
select has_table('public', 'correos_entrantes', 'existe la bandeja de correos');
select has_column('public', 'empresas', 'email_ingreso', 'la empresa tiene casilla de ingreso');
select has_column('public', 'empresas', 'sistema_contable', 'la empresa tiene sistema contable');
select ok(exists (select 1 from storage.buckets where id = 'reportes' and not public), 'el bucket reportes es privado');
select * from finish();
rollback;
