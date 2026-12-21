-- Fase 6: vincular una factura a un pago programado, SIEMPRE con confirmación humana.
-- Un pago programado tiene como máximo una factura (columna) y una factura va a un solo pago (índice único).
create or replace function vincular_factura_pago(p_pago uuid, p_factura uuid) returns void
language plpgsql security definer set search_path = public as $$
declare pp pagos_programados%rowtype; f facturas%rowtype;
begin
  select * into pp from pagos_programados where id = p_pago for update;
  if not found then raise exception 'El pago no existe.' using errcode = 'P0001'; end if;
  if not puede_empresa(pp.empresa_id, array['admin','aprobador','operador']::rol_usuario[]) then
    raise exception 'No tenés permiso para vincular facturas en esta empresa.' using errcode = '42501'; end if;
  if pp.estado = 'omitido' then raise exception 'El pago está omitido.' using errcode = 'P0001'; end if;
  if pp.factura_id is not null then raise exception 'El pago ya tiene una factura asociada.' using errcode = 'P0001'; end if;
  select * into f from facturas where id = p_factura;
  if not found or f.empresa_id <> pp.empresa_id then raise exception 'La factura no existe o es de otra empresa.' using errcode = 'P0001'; end if;
  if f.estado in ('rechazada','duplicada','huerfana') then raise exception 'La factura está en estado %.', f.estado using errcode = 'P0001'; end if;
  if f.moneda is distinct from pp.moneda then raise exception 'La moneda de la factura no coincide con la del pago.' using errcode = 'P0001'; end if;
  if exists (select 1 from pagos_programados x where x.factura_id = p_factura) then
    raise exception 'La factura ya está asociada a otro pago programado.' using errcode = 'P0001'; end if;
  update pagos_programados set factura_id = p_factura where id = p_pago;
  update pagos_habituales set proveedor_id = f.proveedor_id where id = pp.habitual_id and proveedor_id is null;
  insert into logs_auditoria (empresa_id, tabla, registro_id, accion, usuario, detalle)
  values (pp.empresa_id, 'pagos_programados', p_pago, 'vincular_factura', auth.uid(), jsonb_build_object('factura_id', p_factura));
end $$;

create or replace function desvincular_factura_pago(p_pago uuid) returns void
language plpgsql security definer set search_path = public as $$
declare pp pagos_programados%rowtype;
begin
  select * into pp from pagos_programados where id = p_pago for update;
  if not found then raise exception 'El pago no existe.' using errcode = 'P0001'; end if;
  if not puede_empresa(pp.empresa_id, array['admin','aprobador','operador']::rol_usuario[]) then
    raise exception 'No tenés permiso para desvincular facturas en esta empresa.' using errcode = '42501'; end if;
  if pp.factura_id is null then return; end if;
  update pagos_programados set factura_id = null where id = p_pago;
  insert into logs_auditoria (empresa_id, tabla, registro_id, accion, usuario, detalle)
  values (pp.empresa_id, 'pagos_programados', p_pago, 'desvincular_factura', auth.uid(), jsonb_build_object('factura_id', pp.factura_id));
end $$;

revoke execute on function vincular_factura_pago(uuid, uuid), desvincular_factura_pago(uuid) from public, anon;
grant execute on function vincular_factura_pago(uuid, uuid), desvincular_factura_pago(uuid) to authenticated;
