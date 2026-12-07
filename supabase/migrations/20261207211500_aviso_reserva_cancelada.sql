alter table r200_privado.push_llegadas
 drop constraint push_llegadas_tipo_check,
 add constraint push_llegadas_tipo_check
 check (tipo in ('cliente','conductor','admin','salida_cancelada','reserva_cancelada')),
 add column reservacion_id bigint references public.reservaciones(id) on delete cascade,
 drop constraint push_llegadas_horario_id_usuario_id_tipo_key;
create unique index push_llegadas_por_viaje on r200_privado.push_llegadas(horario_id,usuario_id,tipo) where reservacion_id is null;
create unique index push_llegadas_por_reserva on r200_privado.push_llegadas(reservacion_id,usuario_id,tipo) where reservacion_id is not null;

create or replace function r200_privado.push_salida_cancelada() returns trigger
language plpgsql security definer set search_path='' as $$
declare viaje_cancelado boolean;
begin
 select h.cancelado_at is not null into viaje_cancelado from public.horarios h where h.id=new.horario_id;
 insert into r200_privado.push_llegadas(horario_id,usuario_id,tipo,reservacion_id)
 select new.horario_id,u.id,case when viaje_cancelado then 'salida_cancelada' else 'reserva_cancelada' end,
  case when not viaje_cancelado then new.id end
 from auth.users u
 where u.phone_confirmed_at is not null
 and regexp_replace(u.phone,'[^0-9]','','g')='52'||new.telefono_pasajero

 and exists(select 1 from r200_privado.push_dispositivos d where d.usuario_id=u.id)
 on conflict do nothing;
 return new;
end;
$$;
revoke all on function r200_privado.push_salida_cancelada() from public,anon,authenticated;
create or replace function public.r200_push_llegada(p_id uuid,p_token uuid)
returns jsonb language sql security definer set search_path='' as $$
 select jsonb_build_object('tipo',e.tipo,'destinos',coalesce((
  select jsonb_agg(jsonb_build_object('id',s.id,'endpoint',s.endpoint,'keys',jsonb_build_object('p256dh',s.p256dh,'auth',s.auth)))
  from r200_privado.push_dispositivos s where s.usuario_id=e.usuario_id),'[]'::jsonb))
 from r200_privado.push_llegadas e join public.horarios h on h.id=e.horario_id
 where e.id=p_id and e.token=p_token and e.enviado_at is null
 and case when e.tipo='salida_cancelada' then h.cancelado_at is not null else h.cancelado_at is null end
 and case e.tipo
 when 'admin' then exists(select 1 from public.administradores a where a.usuario_id=e.usuario_id)
 when 'conductor' then exists(select 1 from public.conductores c where c.id=h.conductor_id and c.usuario_id=e.usuario_id and c.activo)
   and not exists(select 1 from r200_privado.operadores_mantenimiento m where m.usuario_id=e.usuario_id)
 when 'reserva_cancelada' then exists(select 1 from public.reservaciones r
  join auth.users u on u.id=e.usuario_id and u.phone_confirmed_at is not null
  where r.id=e.reservacion_id and r.horario_id=h.id and r.estado='cancelada' and r.cancelada_por is not null
  and regexp_replace(u.phone,'[^0-9]','','g')='52'||r.telefono_pasajero)
 when 'salida_cancelada' then exists(select 1 from public.reservaciones r
  join auth.users u on u.id=e.usuario_id and u.phone_confirmed_at is not null
  where r.horario_id=h.id and r.estado='cancelada' and r.cancelada_por is not null
  and regexp_replace(u.phone,'[^0-9]','','g')='52'||r.telefono_pasajero)
 else exists(select 1 from public.reservaciones r
  join r200_privado.viajeros_seguimiento s on s.reserva_id=r.id and s.abordo_at is not null
  join auth.users u on u.id=e.usuario_id and u.phone_confirmed_at is not null
  where r.horario_id=h.id and r.estado='confirmada' and regexp_replace(u.phone,'[^0-9]','','g')='52'||r.telefono_pasajero) end;
$$;
