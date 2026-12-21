-- Planes con cuotas finitas: último mes en que se genera el pago habitual (NULL = sin fin).
alter table pagos_habituales add column if not exists vigente_hasta date;
comment on column pagos_habituales.vigente_hasta is 'Último mes en que se genera el pago (planes con cuotas finitas). NULL = sin fin.';

create or replace function public.generar_pagos_mes(p_periodo date, p_empresa uuid default null)
returns integer language plpgsql security definer set search_path to 'public' as $function$
declare v_per date := date_trunc('month', p_periodo)::date; v_n int := 0; h record; v_dia int; v_fin int; v_ok boolean; v_rol text := coalesce(auth.role(), 'service_role');
begin
  for h in select * from pagos_habituales where activo and (p_empresa is null or empresa_id = p_empresa)
                 and (vigente_hasta is null or date_trunc('month', vigente_hasta)::date >= v_per) loop
    if v_rol <> 'service_role' and not puede_empresa(h.empresa_id, array['admin','operador']::rol_usuario[]) then continue; end if;
    v_ok := case h.periodicidad
      when 'mensual' then true
      when 'bimestral' then mod(extract(month from v_per)::int - h.mes_base + 12, 2) = 0
      when 'trimestral' then mod(extract(month from v_per)::int - h.mes_base + 12, 3) = 0
      when 'semestral' then mod(extract(month from v_per)::int - h.mes_base + 12, 6) = 0
      else extract(month from v_per)::int = h.mes_base end;
    if not v_ok then continue; end if;
    v_fin := extract(day from (v_per + interval '1 month - 1 day'))::int;
    v_dia := least(h.dia_vencimiento, v_fin);
    insert into pagos_programados (habitual_id, empresa_id, periodo, fecha_vencimiento, monto, moneda, creado_por)
    values (h.id, h.empresa_id, v_per, v_per + (v_dia - 1), h.monto_estimado, h.moneda, auth.uid())
    on conflict (habitual_id, periodo) do nothing;
    if found then v_n := v_n + 1; end if;
  end loop;
  return v_n;
end $function$;
