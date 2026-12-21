-- Correcciones de la revisión de código.
-- 1) correos_entrantes: la edición directa solo toca estado/motivo/resuelto_por (no `adjuntos` ni `factura_id`).
revoke update on correos_entrantes from authenticated;
grant update (estado, motivo, resuelto_por) on correos_entrantes to authenticated;

-- 5) pagos_programados: factura_id y empresa_id solo cambian vía vincular/desvincular (funciones SECURITY DEFINER).
revoke update on pagos_programados from authenticated;
grant update (estado, monto, fecha_pago, monto_pagado, observaciones) on pagos_programados to authenticated;

-- 4) Mes cerrado: los duplicados (que se guardan solo para auditoría) pasan; mensaje apto para proveedores.
create or replace function facturas_mes_cerrado() returns trigger language plpgsql set search_path = public as $$
begin
  if new.estado <> 'duplicada' and exists (select 1 from cierres_mensuales c where c.empresa_id = new.empresa_id and c.periodo = date_trunc('month', new.fecha_emision)::date) then
    raise exception 'El período de esta factura ya está cerrado. Contactá a Compras para cargarla.' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- 7) Alertas: un pago habitual ya vinculado a una factura no genera una segunda alerta (la factura ya la genera).
create or replace function generar_alertas(p_hoy date default null) returns int
language plpgsql security definer set search_path = public as $$
declare v_hoy date := coalesce(p_hoy, (now() at time zone 'America/Argentina/Buenos_Aires')::date); v_n int;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'Solo el sistema puede generar alertas.' using errcode = '42501'; end if;
  create temp table _a on commit drop as
    select f.empresa_id, 'factura'::text origen, f.id ref_id, f.fecha_vencimiento vence,
           case when f.tipo_cbte = 'NC' then -f.total else f.total end monto, f.moneda,
           ('Factura ' || f.tipo_cbte || ' ' || lpad(f.punto_venta::text, 4, '0') || '-' || lpad(f.numero::text, 8, '0') || ' · ' || p.razon_social) descripcion
      from facturas f join proveedores p on p.id = f.proveedor_id
     where f.estado in ('aprobada','programada') and f.fecha_vencimiento is not null and f.fecha_vencimiento <= v_hoy + 30
    union all
    select pp.empresa_id, 'pago_programado', pp.id, pp.fecha_vencimiento, pp.monto, pp.moneda,
           ('Pago habitual · ' || h.concepto || coalesce(' · ' || h.proveedor_nombre, ''))
      from pagos_programados pp join pagos_habituales h on h.id = pp.habitual_id
     where pp.estado = 'pendiente' and pp.factura_id is null and pp.fecha_vencimiento <= v_hoy + 30;
  insert into alertas (empresa_id, tipo, origen, ref_id, vence, monto, moneda, descripcion)
    select empresa_id, case when vence < v_hoy then 'vencida' when vence <= v_hoy + 7 then 'vence_7' when vence <= v_hoy + 15 then 'vence_15' else 'vence_30' end,
           origen, ref_id, vence, monto, moneda, descripcion from _a
    on conflict (origen, ref_id) do update set tipo = excluded.tipo, vence = excluded.vence, monto = excluded.monto, descripcion = excluded.descripcion, actualizada_at = now();
  delete from alertas a where not exists (select 1 from _a x where x.origen = a.origen and x.ref_id = a.ref_id);
  select count(*) into v_n from alertas;
  drop table _a;
  return v_n;
end $$;
revoke execute on function generar_alertas(date) from public, anon, authenticated;
grant execute on function generar_alertas(date) to service_role;
