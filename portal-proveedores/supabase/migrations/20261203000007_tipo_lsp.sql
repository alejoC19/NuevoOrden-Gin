-- Valor 'LSP' agregado y SIN USO: las liquidaciones de servicios públicos (ARCA 17/18, ej. AySA)
-- se cargan como factura A o B común. Postgres no permite quitar valores de un enum, por eso queda.
alter type tipo_cbte add value if not exists 'LSP';
