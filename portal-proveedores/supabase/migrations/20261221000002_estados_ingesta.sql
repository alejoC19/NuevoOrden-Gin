-- FASE 2 (parte 1): estados nuevos. Va aparte porque Postgres no deja usar un valor de enum en la transacción que lo crea.
-- Se mantienen los 7 estados actuales ('subida' = "recibida"); 'huerfana' lo usa la Fase 6.
alter type estado_factura add value if not exists 'en_revision';
alter type estado_factura add value if not exists 'duplicada';
alter type estado_factura add value if not exists 'huerfana';
