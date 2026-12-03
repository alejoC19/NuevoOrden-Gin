alter table proveedores add column dias_pago integer not null default 0 check (dias_pago >= 0);
comment on column proveedores.dias_pago is 'Días de condición de pago (usado por la regla de semana de pago "dias_condicion")';
