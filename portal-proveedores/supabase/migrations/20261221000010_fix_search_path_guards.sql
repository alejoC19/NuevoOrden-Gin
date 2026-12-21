-- Fija el search_path de dos triggers de las fases 5 y 8 (aviso del linter de Supabase).
alter function pagos_programados_guard() set search_path = public;
alter function facturas_mes_cerrado() set search_path = public;
