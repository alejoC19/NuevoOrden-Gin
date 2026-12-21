-- Fase 8: auditoría, alertas y cierre mensual. Correr con `supabase test db`.
begin;
select plan(6);
select has_table('public', 'alertas', 'existe alertas');
select has_table('public', 'cierres_mensuales', 'existe cierres_mensuales');
select has_trigger('public', 'facturas', 'facturas_audit_trg', 'las facturas se auditan');
select has_trigger('public', 'facturas', 'facturas_mes_cerrado_trg', 'un mes cerrado bloquea facturas nuevas');
select has_function('public', 'cerrar_mes', array['uuid','date'], 'existe cerrar_mes');
select has_function('public', 'generar_alertas', array['date'], 'existe generar_alertas');
select * from finish();
rollback;
