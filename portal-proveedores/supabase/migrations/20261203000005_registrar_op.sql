create unique index ordenes_pago_nro_unico on ordenes_pago (empresa_id, nro_op_bejerman) where nro_op_bejerman is not null;

-- Registra una OP de Bejerman y pasa sus facturas a "pagada", todo en una sola transacción.
-- SECURITY INVOKER: corre con los permisos (RLS) de quien llama; además exige rol admin.
create or replace function registrar_op(p_empresa uuid, p_proveedor uuid, p_semana text, p_nro text, p_fecha date, p_facturas uuid[])
returns uuid language plpgsql security invoker set search_path = public as $$
declare v_total numeric; v_cant int; v_op uuid;
begin
  if not es_admin() then raise exception 'Solo el back office puede registrar órdenes de pago'; end if;
  if coalesce(trim(p_nro), '') = '' then raise exception 'Falta el número de OP de Bejerman'; end if;
  select coalesce(sum(case when tipo_cbte = 'NC' then -total else total end), 0), count(*)
    into v_total, v_cant
    from facturas
   where id = any(p_facturas) and empresa_id = p_empresa and proveedor_id = p_proveedor
     and estado in ('aprobada', 'programada');
  if v_cant = 0 or v_cant <> cardinality(p_facturas) then
    raise exception 'Las facturas deben ser de la misma empresa y proveedor, y estar aprobadas o programadas';
  end if;
  if v_total <= 0 then raise exception 'El total de la OP debe ser mayor a cero (revisá las notas de crédito)'; end if;
  insert into ordenes_pago (empresa_id, proveedor_id, semana_pago, total, estado, nro_op_bejerman)
    values (p_empresa, p_proveedor, p_semana, v_total, 'pagada', trim(p_nro)) returning id into v_op;
  insert into op_facturas (op_id, factura_id) select v_op, unnest(p_facturas);
  update facturas set estado = 'pagada', fecha_pago = p_fecha where id = any(p_facturas);
  return v_op;
end $$;

revoke execute on function registrar_op(uuid, uuid, text, text, date, uuid[]) from public, anon;
grant  execute on function registrar_op(uuid, uuid, text, text, date, uuid[]) to authenticated;
