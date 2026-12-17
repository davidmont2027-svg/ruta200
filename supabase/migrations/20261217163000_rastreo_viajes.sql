create table r200_privado.rastreo_viajes (
 horario_id bigint primary key references public.horarios(id) on delete cascade,
 conductor_id bigint not null references public.conductores(id) on delete cascade,
 lat double precision not null check(lat between -90 and 90),
 lon double precision not null check(lon between -180 and 180),
 actualizado_at timestamptz not null default now(),
 vence_at timestamptz not null
);
create table r200_privado.rastreo_enlaces (
 reserva_id bigint primary key references public.reservaciones(id) on delete cascade,
 horario_id bigint not null references r200_privado.rastreo_viajes(horario_id) on delete cascade,
 hash bytea unique not null
);
alter table r200_privado.rastreo_viajes enable row level security;
alter table r200_privado.rastreo_enlaces enable row level security;
revoke all on r200_privado.rastreo_viajes, r200_privado.rastreo_enlaces from public, anon, authenticated;

create view r200_privado.rastreo_elegible with (security_invoker=true) as
 select h.id, h.conductor_id, c.usuario_id, h.origen, h.destino,
   public.r200_salida(h.fecha,h.hora_salida,h.origen) as salida
 from public.horarios h join public.conductores c on c.id=h.conductor_id
 where h.activo and h.cancelado_at is null and c.activo
   and not exists(select 1 from r200_privado.viajes_finalizados f where f.horario_id=h.id);
revoke all on r200_privado.rastreo_elegible from public, anon, authenticated;

create function public.r200_rastreo_conductor(p_horario bigint, p_accion text, p_lat double precision default null, p_lon double precision default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare viaje record;
begin
 if auth.uid() is null then return false; end if;
 if p_accion='detener' then
   delete from r200_privado.rastreo_viajes v using public.conductores c
   where v.horario_id=p_horario and v.conductor_id=c.id and c.usuario_id=auth.uid();
   return found;
 end if;
 select * into viaje from r200_privado.rastreo_elegible
 where id=p_horario and usuario_id=auth.uid() and now() between salida and salida+interval '6 hours';
 if not found then return false; end if;
 if p_accion='ver' then return true; end if;
 if p_accion not in ('iniciar','actualizar') or p_accion is null
    or p_lat is null or p_lon is null or p_lat not between -90 and 90 or p_lon not between -180 and 180 then
   return false;
 end if;
 perform pg_advisory_xact_lock(200, viaje.conductor_id::integer);
 if p_accion='iniciar' then
   delete from r200_privado.rastreo_viajes where conductor_id=viaje.conductor_id and horario_id<>p_horario;
   insert into r200_privado.rastreo_viajes(horario_id,conductor_id,lat,lon,vence_at)
     values(p_horario,viaje.conductor_id,p_lat,p_lon,viaje.salida+interval '6 hours')
     on conflict(horario_id) do update set lat=excluded.lat,lon=excluded.lon,actualizado_at=now(),vence_at=excluded.vence_at;
   return true;
 end if;
 update r200_privado.rastreo_viajes set lat=p_lat,lon=p_lon,actualizado_at=now()
 where horario_id=p_horario and conductor_id=viaje.conductor_id and vence_at>now();
 return found;
end $$;

create function public.r200_rastreo_boleto(p_clave text, p_enlace text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare reserva record;
begin
 if p_clave is null or p_clave !~ '^[a-f0-9]{64}$' or (p_enlace is not null and p_enlace !~ '^[a-f0-9]{64}$') then
   return false;
 end if;
 select r.id,r.horario_id into reserva from public.reservaciones r
 join r200_privado.rastreo_elegible h on h.id=r.horario_id
 where r.clave_hash=encode(sha256(convert_to(p_clave,'UTF8')),'hex') and r.estado='confirmada';
 if not found then return false; end if;
 if p_enlace is null then
   return exists(select 1 from r200_privado.rastreo_viajes where horario_id=reserva.horario_id and vence_at>now());
 end if;
 insert into r200_privado.rastreo_enlaces(reserva_id,horario_id,hash)
 select reserva.id,v.horario_id,sha256(convert_to(p_enlace,'UTF8'))
 from r200_privado.rastreo_viajes v where v.horario_id=reserva.horario_id and v.vence_at>now()
 on conflict(reserva_id) do update set hash=excluded.hash,horario_id=excluded.horario_id;
 return found;
end $$;

create function public.r200_rastreo_publico(p_enlace text)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('lat',v.lat,'lon',v.lon,'actualizado',v.actualizado_at,'origen',h.origen,'destino',h.destino)
 from r200_privado.rastreo_enlaces e
 join r200_privado.rastreo_viajes v on v.horario_id=e.horario_id
 join r200_privado.rastreo_elegible h on h.id=v.horario_id
 join public.reservaciones r on r.id=e.reserva_id and r.horario_id=h.id
 where p_enlace ~ '^[a-f0-9]{64}$' and e.hash=sha256(convert_to(p_enlace,'UTF8'))
 and v.conductor_id=h.conductor_id and v.vence_at>now() and r.estado='confirmada'
$$;
revoke all on function public.r200_rastreo_conductor(bigint,text,double precision,double precision) from public, anon, authenticated;
revoke all on function public.r200_rastreo_boleto(text,text),public.r200_rastreo_publico(text) from public, anon, authenticated;
grant execute on function public.r200_rastreo_conductor(bigint,text,double precision,double precision) to authenticated;
grant execute on function public.r200_rastreo_boleto(text,text),public.r200_rastreo_publico(text) to anon, authenticated;
