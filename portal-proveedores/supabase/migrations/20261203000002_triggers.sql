-- Helper: ¿el usuario es back office? El rol vive en app_metadata (solo editable con service_role desde el panel).
create or replace function es_admin() returns boolean
language sql stable set search_path = public as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'rol', '') = 'admin'
$$;

create or replace function mi_proveedor_id() returns uuid
language sql stable security definer set search_path = public as $$
  select proveedor_id from usuarios_proveedor where auth_user_id = auth.uid()
$$;

-- Guarda de cambios: el proveedor no puede tocar campos del back office ni saltar de estado.
create or replace function facturas_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if es_admin() or current_user in ('postgres','service_role') then
    if tg_op = 'UPDATE' and new.estado = 'aprobada' and old.estado <> 'aprobada' then
      new.fecha_aprobacion := now();
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.estado := 'subida';
    new.motivo_observacion := null;
    new.semana_carga := null; new.semana_pago := null;
    new.concepto := null; new.centro_costo := null;
    new.descargada_local := false; new.ruta_local := null;
    new.fecha_subida := now();
    new.fecha_aprobacion := null; new.fecha_pago := null;
    return new;
  end if;

  -- UPDATE del proveedor: solo re-subir una factura observada; vuelve a 'subida'
  if old.estado <> 'observada' then
    raise exception 'Solo se puede corregir una factura observada';
  end if;
  if new.proveedor_id <> old.proveedor_id or new.empresa_id <> old.empresa_id then
    raise exception 'No se puede cambiar proveedor ni empresa';
  end if;
  new.estado := 'subida';
  new.motivo_observacion := null;
  new.semana_carga := old.semana_carga; new.semana_pago := old.semana_pago;
  new.concepto := old.concepto; new.centro_costo := old.centro_costo;
  new.descargada_local := false; new.ruta_local := null;
  new.fecha_subida := now();
  new.fecha_aprobacion := old.fecha_aprobacion; new.fecha_pago := old.fecha_pago;
  return new;
end $$;

create trigger facturas_guard_trg before insert or update on facturas
for each row execute function facturas_guard();

-- Todo cambio de estado queda en historial_estados
create or replace function facturas_historial() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into historial_estados (factura_id, estado_anterior, estado_nuevo, usuario, comentario)
    values (new.id, null, new.estado, auth.uid(), 'Factura subida');
  elsif new.estado is distinct from old.estado then
    insert into historial_estados (factura_id, estado_anterior, estado_nuevo, usuario, comentario)
    values (new.id, old.estado, new.estado, auth.uid(), new.motivo_observacion);
  end if;
  return new;
end $$;

create trigger facturas_historial_trg after insert or update on facturas
for each row execute function facturas_historial();

revoke execute on function mi_proveedor_id() from public, anon;
grant  execute on function mi_proveedor_id() to authenticated;
revoke execute on function facturas_historial() from public, anon, authenticated;
