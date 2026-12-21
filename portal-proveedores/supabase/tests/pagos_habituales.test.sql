-- Fase 5: pagos habituales y programados. Correr con `supabase test db`.
begin;
select plan(5);
select has_table('public', 'pagos_habituales', 'existe el catálogo de pagos habituales');
select has_table('public', 'pagos_programados', 'existen los pagos programados');
select has_index('public', 'pagos_programados', 'pagos_programados_factura_unica', 'una factura no se asocia a dos pagos programados');
select col_is_unique('public', 'pagos_programados', array['habitual_id','periodo'], 'un solo pago programado por habitual y período');
select has_function('public', 'generar_pagos_mes', array['date','uuid'], 'existe generar_pagos_mes');
select * from finish();
rollback;
