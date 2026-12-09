alter table public.reservaciones
 add column tarifa_asiento integer not null default 250 check (tarifa_asiento > 0);

create function r200_privado.fijar_tarifa_reserva() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 select case when h.origen='Tepic' and h.destino='Las Juntas, Puerto Vallarta' then 300 else 250 end
 into new.tarifa_asiento
 from public.horarios h where h.id=new.horario_id;
 return new;
end;
$$;
revoke all on function r200_privado.fijar_tarifa_reserva() from public,anon,authenticated;
create trigger r200_fijar_tarifa_reserva before insert on public.reservaciones
for each row execute function r200_privado.fijar_tarifa_reserva();

CREATE OR REPLACE FUNCTION public.r200_ticket_interno(p_id bigint)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('viaje_cancelado',h.cancelado_at is not null,'motivo_cancelacion',r.motivo_cancelacion,'cancelada_por_conductor',r.cancelada_por is not null,'conductor',c.nombre,'vehiculo_id',h.vehiculo_id,'folio',r.folio,'folio_corto',coalesce(
  'R200-'||f.conductor_id||'-'||lpad(f.numero::text,greatest(2,length(f.numero::text)),'0'),
  'R200-B'||r.id),'estado',r.estado,'pasajero',r.nombre_pasajero,'telefono',r.telefono_pasajero,'asientos',r.asientos,'total',r.asientos*r.tarifa_asiento,'origen',h.origen,'destino',h.destino,'fecha',h.fecha,'punto_encuentro',h.punto_encuentro,'hora',to_char(h.hora_salida,'HH24:MI'),'salida',public.r200_salida(h.fecha,h.hora_salida,h.origen),'cancelable_hasta',public.r200_salida(h.fecha,h.hora_salida,h.origen)-interval '30 minutes','vehiculo',concat_ws(' ',v.marca,v.modelo,v.anio,v.color),'creada',r.created_at,'cancelada',r.cancelada_at)
 from public.reservaciones r join public.horarios h on h.id=r.horario_id join public.vehiculos v on v.id=h.vehiculo_id left join public.conductores c on c.id=h.conductor_id left join r200_privado.folios_conductor f on f.reservacion_id=r.id where r.id=p_id;
$function$;
