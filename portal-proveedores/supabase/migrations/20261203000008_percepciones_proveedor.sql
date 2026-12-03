-- Percepciones que el portal leyó del PDF al subir la factura (ej. AySA: «Perc. IVA», «Perc. IIBB CABA»).
-- Es información del proveedor/PDF: Compras la usa para precargar el desglose de Bejerman (detalle_impositivo, que sí es de back office).
alter table facturas add column percepciones_proveedor jsonb
  check (percepciones_proveedor is null or jsonb_typeof(percepciones_proveedor) = 'array');
comment on column facturas.percepciones_proveedor is
  'Leído del PDF: [{"tipo":"IVA"|"IIBB_CABA"|"GANANCIAS","importe":0}]. Solo sugerencia para Compras.';
