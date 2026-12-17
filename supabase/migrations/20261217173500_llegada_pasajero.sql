create table r200_privado.llegada_pasajero (
 reserva_id bigint primary key references public.reservaciones(id) on delete cascade,
 llegado_at timestamptz not null default now()
);
alter table r200_privado.llegada_pasajero enable row level security;
revoke all on r200_privado.llegada_pasajero from public,anon,authenticated;
create function public.r200_llegue_pasajero(p_clave text)
returns boolean language plpgsql security definer set search_path='' as $$
declare reserva bigint;
begin
 select r.id into reserva from public.reservaciones r
 join public.horarios h on h.id=r.horario_id
 where p_clave ~ '^[a-f0-9]{64}$' and r.clave_hash=encode(sha256(convert_to(p_clave,'UTF8')),'hex')
 and r.estado='confirmada' and h.cancelado_at is null
 and not exists(select 1 from r200_privado.viajes_finalizados f where f.horario_id=h.id)
 and now() between public.r200_salida(h.fecha,h.hora_salida,h.origen)-interval '2 hours'
               and public.r200_salida(h.fecha,h.hora_salida,h.origen)+interval '2 hours';
 if not found then return false;end if;
 insert into r200_privado.llegada_pasajero(reserva_id) values(reserva) on conflict do nothing;
 return true;
end $$;
create function public.r200_llegadas_pasajeros(p_horario bigint)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(r.id),'[]'::jsonb)
 from r200_privado.llegada_pasajero l join public.reservaciones r on r.id=l.reserva_id
 where r.horario_id=p_horario and r.estado='confirmada'
 and auth.uid() is not null and public.r200_operador(p_horario)
$$;
revoke all on function public.r200_llegue_pasajero(text),public.r200_llegadas_pasajeros(bigint) from public,anon,authenticated;
grant execute on function public.r200_llegue_pasajero(text) to anon,authenticated;
grant execute on function public.r200_llegadas_pasajeros(bigint) to authenticated;