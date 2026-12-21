-- Fase 4: OP, pagos y aprobación por monto. Correr con `supabase test db`.
begin;
select plan(6);
select has_function('public', 'crear_op', 'existe crear_op');
select has_function('public', 'aprobar_op', 'existe aprobar_op');
select has_function('public', 'registrar_pago', 'existe registrar_pago');
select has_function('public', 'puede_aprobar', 'existe puede_aprobar');
select has_index('public', 'op_facturas', 'op_facturas_una_activa', 'una factura no puede estar en dos OP activas');
select has_table('public', 'logs_auditoria', 'existe el log de auditoría');
select * from finish();
rollback;
