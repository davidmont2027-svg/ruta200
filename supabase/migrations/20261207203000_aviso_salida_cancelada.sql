alter table r200_privado.push_llegadas
 drop constraint push_llegadas_tipo_check,
 add constraint push_llegadas_tipo_check
 check (tipo in ('cliente','conductor','admin','salida_cancelada'));

create function r200_privado.push_salida_cancelada() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into r200_privado.push_llegadas(horario_id,usuario_id,tipo)
 select new.horario_id,u.id,'salida_cancelada'
 from auth.users u
 where u.phone_confirmed_at is not null
 and regexp_replace(u.phone,'[^0-9]','','g')='52'||new.telefono_pasajero
 and exists(select 1 from public.horarios h where h.id=new.horario_id and h.cancelado_at is not null)
 and exists(select 1 from r200_privado.push_dispositivos d where d.usuario_id=u.id)
 on conflict do nothing;
 return new;
end;
$$;
revoke all on function r200_privado.push_salida_cancelada() from public,anon,authenticated;
create trigger r200_push_salida_cancelada after update of estado on public.reservaciones
for each row when (old.estado='confirmada' and new.estado='cancelada' and new.cancelada_por is not null)
execute function r200_privado.push_salida_cancelada();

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
 when 'salida_cancelada' then exists(select 1 from public.reservaciones r
  join auth.users u on u.id=e.usuario_id and u.phone_confirmed_at is not null
  where r.horario_id=h.id and r.estado='cancelada' and r.cancelada_por is not null
  and regexp_replace(u.phone,'[^0-9]','','g')='52'||r.telefono_pasajero)
 else exists(select 1 from public.reservaciones r
  join r200_privado.viajeros_seguimiento s on s.reserva_id=r.id and s.abordo_at is not null
  join auth.users u on u.id=e.usuario_id and u.phone_confirmed_at is not null
  where r.horario_id=h.id and r.estado='confirmada' and regexp_replace(u.phone,'[^0-9]','','g')='52'||r.telefono_pasajero) end;
$$;
