-- Datos semilla (solo desarrollo). CUIT de Tajanat y Explotaciones Coloniales: pendientes.
insert into empresas (id, nombre, cuit) values
  ('00000000-0000-0000-0000-0000000000e1','Taurusmania S.A.','30708039442'),
  ('00000000-0000-0000-0000-0000000000e2','Borders','30687104133'),
  ('00000000-0000-0000-0000-0000000000e3','Tajanat',null),
  ('00000000-0000-0000-0000-0000000000e4','Explotaciones Coloniales',null)
on conflict do nothing;

-- Proveedores de prueba con CUIT ficticios
insert into proveedores (id, cuit, razon_social, email, condicion_iva, concepto_default, centro_costo_default) values
  ('00000000-0000-0000-0000-0000000000a1','30111111118','Limpieza Total S.R.L.','prov1@example.com','Responsable Inscripto','Limpieza','PLAYA-GENERAL'),
  ('00000000-0000-0000-0000-0000000000a2','30222222229','Seguridad Norte S.A.','prov2@example.com','Responsable Inscripto','Seguridad',null),
  ('00000000-0000-0000-0000-0000000000a3','20333333334','Juan Pérez (monotributo)','prov3@example.com','Monotributo',null,null)
on conflict do nothing;
-- Los usuarios de Auth (3 proveedores + 1 admin) se crean con: npm run seed:usuarios (etapa 2)
