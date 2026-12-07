-- Keep the existing UUID and private ticket link intact.
lock table public.reservaciones in share row exclusive mode;

create table r200_privado.contador_boletos (
 conductor_id bigint primary key,
 ultimo bigint not null
);

create table r200_privado.folios_conductor (
 reservacion_id bigint primary key references public.reservaciones(id) on delete cascade,
 conductor_id bigint not null,
 numero bigint not null,
 emitido timestamptz not null,
 unique (conductor_id, numero)
);
create index folios_conductor_emitido on r200_privado.folios_conductor (conductor_id, emitido);
alter table r200_privado.contador_boletos enable row level security;
alter table r200_privado.folios_conductor enable row level security;

insert into r200_privado.folios_conductor
select r.id,h.conductor_id,row_number() over(partition by h.conductor_id order by r.created_at,r.id),r.created_at
from public.reservaciones r join public.horarios h on h.id=r.horario_id
where h.conductor_id is not null;

insert into r200_privado.contador_boletos
select conductor_id,max(numero) from r200_privado.folios_conductor group by conductor_id;

create function r200_privado.asignar_folio_conductor() returns trigger
language plpgsql security definer set search_path='' as $$
declare operador bigint; siguiente bigint;
begin
 select conductor_id into operador from public.horarios where id=new.horario_id;
 if operador is null then return new; end if;
 insert into r200_privado.contador_boletos as contador values(operador,1)
 on conflict(conductor_id) do update set ultimo=contador.ultimo+1
 returning ultimo into siguiente;
 insert into r200_privado.folios_conductor values(new.id,operador,siguiente,new.created_at);
 return new;
end;
$$;
revoke all on function r200_privado.asignar_folio_conductor() from public;
create trigger r200_asignar_folio_conductor after insert on public.reservaciones
for each row execute function r200_privado.asignar_folio_conductor();

create function public.r200_conteo_boletos() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare ahora timestamp := statement_timestamp() at time zone 'America/Mazatlan';
begin
 if auth.uid() is null or r200_privado.operador_en_mantenimiento() then
  raise exception using errcode='42501',message='Acceso no autorizado.';
 end if;
 return (
  select coalesce(jsonb_agg(to_jsonb(x) order by x.nombre,x.id),'[]'::jsonb)
  from (
   select c.id,c.nombre,
    count(f.reservacion_id) filter(where f.emitido >= (date_trunc('week',ahora) at time zone 'America/Mazatlan')) as semana,
    count(f.reservacion_id) filter(where f.emitido >= (date_trunc('month',ahora) at time zone 'America/Mazatlan')) as mes,
    count(f.reservacion_id) filter(where f.emitido >= (date_trunc('year',ahora) at time zone 'America/Mazatlan')) as anio
   from public.conductores c
   left join r200_privado.folios_conductor f on f.conductor_id=c.id
    and f.emitido >= (least(date_trunc('year',ahora),date_trunc('week',ahora)) at time zone 'America/Mazatlan')
   where c.activo and (c.usuario_id=auth.uid() or public.es_administrador())
   group by c.id,c.nombre
  ) x
 );
end;
$$;
revoke all on function public.r200_conteo_boletos() from public,anon;
grant execute on function public.r200_conteo_boletos() to authenticated;

CREATE OR REPLACE FUNCTION public.r200_ticket_interno(p_id bigint)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('viaje_cancelado',h.cancelado_at is not null,'motivo_cancelacion',r.motivo_cancelacion,'cancelada_por_conductor',r.cancelada_por is not null,'conductor',c.nombre,'vehiculo_id',h.vehiculo_id,'folio',r.folio,'folio_corto',coalesce(
  'R200-'||f.conductor_id||'-'||lpad(f.numero::text,greatest(2,length(f.numero::text)),'0'),
  'R200-B'||r.id),'estado',r.estado,'pasajero',r.nombre_pasajero,'telefono',r.telefono_pasajero,'asientos',r.asientos,'total',r.asientos*250,'origen',h.origen,'destino',h.destino,'fecha',h.fecha,'punto_encuentro',h.punto_encuentro,'hora',to_char(h.hora_salida,'HH24:MI'),'salida',public.r200_salida(h.fecha,h.hora_salida,h.origen),'cancelable_hasta',public.r200_salida(h.fecha,h.hora_salida,h.origen)-interval '30 minutes','vehiculo',concat_ws(' ',v.marca,v.modelo,v.anio,v.color),'creada',r.created_at,'cancelada',r.cancelada_at)
 from public.reservaciones r join public.horarios h on h.id=r.horario_id join public.vehiculos v on v.id=h.vehiculo_id left join public.conductores c on c.id=h.conductor_id left join r200_privado.folios_conductor f on f.reservacion_id=r.id where r.id=p_id;
$function$;
