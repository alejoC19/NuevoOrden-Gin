-- Liquidación de servicios públicos (códigos 17 y 18 de ARCA, ej. AySA). La letra (A/B) va en facturas.letra.
alter type tipo_cbte add value if not exists 'LSP';
