create table r200_privado.cambios_hora_salida (
 id bigint generated always as identity primary key,
 horario_id bigint not null references public.horarios(id) on delete cascade,
 hora_anterior time not null,
 hora_nueva time not null,
 cambiado_at timestamptz not null default clock_timestamp()
);
create index on r200_privado.cambios_hora_salida (horario_id,id desc);
alter table r200_privado.cambios_hora_salida enable row level security;
revoke all on r200_privado.cambios_hora_salida from public, anon, authenticated;

create function r200_privado.registrar_cambio_hora_salida()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into r200_privado.cambios_hora_salida(horario_id,hora_anterior,hora_nueva)
 values(new.id,old.hora_salida,new.hora_salida);
 return new;
end $$;
revoke all on function r200_privado.registrar_cambio_hora_salida() from public, anon, authenticated;
create trigger r200_cambio_hora_salida after update of hora_salida on public.horarios
 for each row when (old.hora_salida is distinct from new.hora_salida)
 execute function r200_privado.registrar_cambio_hora_salida();

CREATE OR REPLACE FUNCTION public.r200_ticket_interno(p_id bigint)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('hora_anterior',(select to_char(ch.hora_anterior,'HH24:MI') from r200_privado.cambios_hora_salida ch where ch.horario_id=h.id and ch.cambiado_at>=r.created_at and ch.hora_nueva=h.hora_salida order by ch.id desc limit 1),'viaje_cancelado',h.cancelado_at is not null,'motivo_cancelacion',r.motivo_cancelacion,'cancelada_por_conductor',r.cancelada_por is not null,'conductor',c.nombre,'vehiculo_id',h.vehiculo_id,'folio',r.folio,'folio_corto',coalesce(
  'R200-'||f.conductor_id||'-'||lpad(f.numero::text,greatest(2,length(f.numero::text)),'0'),
  'R200-B'||r.id),'estado',r.estado,'pasajero',r.nombre_pasajero,'telefono',r.telefono_pasajero,'asientos',r.asientos,'total',r.asientos*r.tarifa_asiento,'origen',h.origen,'destino',h.destino,'fecha',h.fecha,'punto_encuentro',h.punto_encuentro,'hora',to_char(h.hora_salida,'HH24:MI'),'salida',public.r200_salida(h.fecha,h.hora_salida,h.origen),'cancelable_hasta',public.r200_salida(h.fecha,h.hora_salida,h.origen)-interval '30 minutes','vehiculo',concat_ws(' ',v.marca,v.modelo,v.anio,v.color),'creada',r.created_at,'cancelada',r.cancelada_at)
 from public.reservaciones r join public.horarios h on h.id=r.horario_id join public.vehiculos v on v.id=h.vehiculo_id left join public.conductores c on c.id=h.conductor_id left join r200_privado.folios_conductor f on f.reservacion_id=r.id where r.id=p_id;
$function$
;

create function public.r200_aviso_cambio_hora(p_horario bigint)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare cambio record;
begin
 if auth.uid() is null or public.r200_operador(p_horario) is not true then
  raise exception 'Sin permiso para consultar esta salida' using errcode='42501';
 end if;
 select ch.hora_anterior,ch.hora_nueva,ch.cambiado_at into cambio
 from r200_privado.cambios_hora_salida ch join public.horarios h on h.id=ch.horario_id
 where ch.horario_id=p_horario and h.cancelado_at is null and ch.hora_nueva=h.hora_salida
 order by ch.id desc limit 1;
 if not found then return null;end if;
 return jsonb_build_object('anterior',to_char(cambio.hora_anterior,'HH24:MI'),
   'nueva',to_char(cambio.hora_nueva,'HH24:MI'),'reservas',(
    select coalesce(jsonb_agg(id order by id),'[]'::jsonb)
    from public.reservaciones where horario_id=p_horario and estado='confirmada' and created_at<=cambio.cambiado_at));
end $$;
revoke all on function public.r200_aviso_cambio_hora(bigint) from public, anon, authenticated;
grant execute on function public.r200_aviso_cambio_hora(bigint) to authenticated;