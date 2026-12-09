alter table r200_privado.push_eventos
 add column tipo text not null default 'nueva_reserva' check(tipo in ('nueva_reserva','cancelada_por_pasajero')),
 drop constraint push_eventos_reservacion_id_key,
 add unique(reservacion_id,tipo);

CREATE OR REPLACE FUNCTION r200_privado.push_nueva_reserva()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare usuario uuid; evento uuid; tipo_evento text;
begin
 select c.usuario_id into usuario from public.horarios h join public.conductores c on c.id=h.conductor_id where h.id=new.horario_id and c.activo;
 if usuario is null then return new; end if;
 tipo_evento:=case when tg_op='UPDATE' then 'cancelada_por_pasajero' else 'nueva_reserva' end;
 insert into r200_privado.push_eventos(reservacion_id,usuario_id,tipo) values(new.id,usuario,tipo_evento) on conflict(reservacion_id,tipo) do nothing returning id into evento;
 if evento is not null then
  begin perform r200_privado.push_solicitar(evento); exception when others then null; end;
 end if;
 return new;
end $function$;

CREATE OR REPLACE FUNCTION public.r200_push_tomar(p_id uuid, p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e r200_privado.push_eventos; destinos jsonb;
begin
 select * into e from r200_privado.push_eventos where id=p_id and token=p_token and estado in ('pendiente','procesando') and (lock_hasta is null or lock_hasta<now()) for update;
 if not found then return null; end if;
 if not exists(select 1 from public.reservaciones r join public.horarios h on h.id=r.horario_id
 join public.conductores c on c.id=h.conductor_id
 where r.id=e.reservacion_id and c.activo and c.usuario_id=e.usuario_id
 and ((e.tipo='nueva_reserva' and r.estado='confirmada')
   or (e.tipo='cancelada_por_pasajero' and r.estado='cancelada' and r.cancelada_por is null))) then update r200_privado.push_eventos set estado='omitido' where id=e.id; return jsonb_build_object('skip',true); end if;
 destinos:=public.r200_push_destinos(e.usuario_id);
 if jsonb_array_length(destinos)=0 then update r200_privado.push_eventos set estado='omitido' where id=e.id; return jsonb_build_object('skip',true); end if;
 update r200_privado.push_eventos set estado='procesando',lock_hasta=now()+interval '1 minute' where id=e.id;
 return jsonb_build_object('destinos',destinos,'eventId',e.id,'tipo',e.tipo);
end $function$;

create trigger r200_push_cancelacion_pasajero
after update of estado on public.reservaciones
for each row when (old.estado='confirmada' and new.estado='cancelada' and new.cancelada_por is null)
execute function r200_privado.push_nueva_reserva();
