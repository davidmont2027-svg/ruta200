
create table r200_privado.cuentas_transferencia (
 conductor_id bigint primary key references public.conductores(id) on delete cascade,
 banco text not null,
 titular text not null,
 clabe text not null check (clabe ~ '^[0-9]{18}$')
);
create table r200_privado.pagos_transferencia (
 reservacion_id bigint primary key references public.reservaciones(id) on delete cascade,
 conductor_id bigint not null references public.conductores(id),
 banco text not null,
 titular text not null,
 clabe text not null,
 rastreo text,
 confirmado_at timestamptz,
 confirmado_por uuid references auth.users(id) on delete set null,
 unique(clabe,rastreo)
);
alter table r200_privado.cuentas_transferencia enable row level security;
alter table r200_privado.pagos_transferencia enable row level security;
revoke all on r200_privado.cuentas_transferencia,r200_privado.pagos_transferencia from public,anon,authenticated;

create function public.r200_cuenta_transferencia(p_banco text default null,p_titular text default null,p_clabe text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare cid bigint; cuenta jsonb; digito integer;
begin
 select id into cid from public.conductores where activo and usuario_id=auth.uid() order by id limit 1;
 if cid is null or r200_privado.operador_en_mantenimiento() then return null; end if;
 if p_banco is not null or p_titular is not null or p_clabe is not null then
  if coalesce(length(btrim(p_banco)),0) not between 2 and 80
   or coalesce(length(btrim(p_titular)),0) not between 2 and 120
   or coalesce(p_clabe,'') !~ '^[0-9]{18}$' then raise exception 'Revisa el banco, titular y CLABE de 18 dígitos'; end if;
  select (10-sum((substr(p_clabe,i,1)::integer*(array[3,7,1])[(i-1)%3+1])%10)%10)%10 into digito
  from generate_series(1,17) as s(i);
  if digito<>right(p_clabe,1)::integer then raise exception 'Revisa la CLABE, el dígito verificador no coincide'; end if;
  insert into r200_privado.cuentas_transferencia values(cid,btrim(p_banco),btrim(p_titular),p_clabe)
  on conflict(conductor_id) do update set banco=excluded.banco,titular=excluded.titular,clabe=excluded.clabe;
 end if;
 select jsonb_build_object('banco',c.banco,'titular',c.titular,'clabe',c.clabe) into cuenta
 from r200_privado.cuentas_transferencia c where c.conductor_id=cid;
 return coalesce(cuenta,'{}'::jsonb);
end $$;

alter table r200_privado.push_eventos drop constraint push_eventos_tipo_check,
 add constraint push_eventos_tipo_check check(tipo in ('nueva_reserva','cancelada_por_pasajero','transferencia_reportada'));

create function public.r200_pago_boleto(p_clave text,p_accion text default 'ver',p_rastreo text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.reservaciones; h public.horarios; p r200_privado.pagos_transferencia;
 cuenta r200_privado.cuentas_transferencia; habilitado boolean; clave text; usuario uuid; evento uuid;
begin
 if coalesce(p_clave,'') !~ '^[a-f0-9]{64}$' then raise exception 'Enlace de boleto inválido'; end if;
 if p_accion is null or p_accion not in ('ver','transferencia','reportar') then raise exception 'Acción inválida';end if;
 select * into r from public.reservaciones where clave_hash=encode(sha256(convert_to(p_clave,'UTF8')),'hex');
 if not found then raise exception 'Boleto no encontrado';end if;
 select * into h from public.horarios where id=r.horario_id;
 if p_accion<>'ver' then
  select * into h from public.horarios where id=r.horario_id for update;
  select * into r from public.reservaciones where id=r.id for update;
  if not found then raise exception 'Boleto no encontrado';end if;
 end if;
 select * into p from r200_privado.pagos_transferencia where reservacion_id=r.id;
 select ct.* into cuenta from r200_privado.cuentas_transferencia ct 
 join public.conductores c on c.id=ct.conductor_id and c.activo where ct.conductor_id=h.conductor_id;
 habilitado:=coalesce(r.estado='confirmada' and h.cancelado_at is null and
 public.r200_salida(h.fecha,h.hora_salida,h.origen)>clock_timestamp(),false);
 if p_accion='transferencia' and p.reservacion_id is null then
  if not habilitado or cuenta.conductor_id is null then raise exception 'Transferencia no disponible para este boleto';end if;
  insert into r200_privado.pagos_transferencia(reservacion_id,conductor_id,banco,titular,clabe)
  values(r.id,cuenta.conductor_id,cuenta.banco,cuenta.titular,cuenta.clabe) returning * into p;
 end if;
 if p_accion='reportar' then
  clave:=upper(btrim(p_rastreo));
  if coalesce(clave,'') !~ '^[A-Z0-9-]{6,64}$' then raise exception 'Escribe una clave de rastreo válida';end if;
  if p.reservacion_id is null then raise exception 'Primero elige transferencia';end if;
  if p.rastreo is not null and p.rastreo<>clave then raise exception 'Ya registraste una transferencia para este boleto';end if;
  if p.rastreo is null then
   begin
    update r200_privado.pagos_transferencia set rastreo=clave where reservacion_id=r.id returning * into p;
   exception when unique_violation then raise exception 'Esa clave de rastreo ya está registrada';end;
   select usuario_id into usuario from public.conductores where id=p.conductor_id and activo;
   if usuario is not null then
    insert into r200_privado.push_eventos(reservacion_id,usuario_id,tipo) values(r.id,usuario,'transferencia_reportada')
    on conflict(reservacion_id,tipo) do nothing returning id into evento;
    if evento is not null then
     begin perform r200_privado.push_solicitar(evento); exception when others then null; end;
    end if;
   end if;
  end if;
 end if;
 return jsonb_build_object('disponible',habilitado and (cuenta.conductor_id is not null or p.reservacion_id is not null),
  'estado',case when p.confirmado_at is not null then 'pagado' when p.rastreo is not null then 'pendiente' else 'sin_reporte' end,
  'reportable',p.reservacion_id is not null and p.rastreo is null,
  'cuenta',case when habilitado and p.reservacion_id is not null and p.rastreo is null then
   jsonb_build_object('banco',p.banco,'titular',p.titular,'clabe',p.clabe) else null end);
end $$;

create function public.r200_transferencias(p_confirmar bigint default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or r200_privado.operador_en_mantenimiento() then raise exception 'Acceso no autorizado';end if;
 if p_confirmar is not null then
  update r200_privado.pagos_transferencia p set confirmado_at=coalesce(p.confirmado_at,now()),confirmado_por=coalesce(p.confirmado_por,auth.uid())
  where p.reservacion_id=p_confirmar and p.rastreo is not null and exists(
   select 1 from public.conductores c where c.id=p.conductor_id and c.activo and c.usuario_id=auth.uid());
  if not found then raise exception 'Solo el conductor que recibe el abono puede confirmar este pago';end if;
 end if;
 return coalesce((
  select jsonb_agg(to_jsonb(items)) from (
   select r.id,r.nombre_pasajero as pasajero,c.nombre as conductor,h.origen,h.destino,h.fecha,
    r.estado,r.tarifa_asiento*r.asientos as total,p.rastreo,p.confirmado_at,
    'R200-'||f.conductor_id||'-'||lpad(f.numero::text,greatest(2,length(f.numero::text)),'0') as folio,
    c.activo and c.usuario_id=auth.uid() as puede_confirmar
   from r200_privado.pagos_transferencia p join public.reservaciones r on r.id=p.reservacion_id
   join public.horarios h on h.id=r.horario_id join public.conductores c on c.id=p.conductor_id
   left join r200_privado.folios_conductor f on f.reservacion_id=r.id
   where p.rastreo is not null and (public.es_administrador() or (c.activo and c.usuario_id=auth.uid()))
   order by (p.confirmado_at is not null),r.id desc limit 200
  ) items
 ),'[]'::jsonb);
end $$;

revoke all on function public.r200_cuenta_transferencia(text,text,text),public.r200_transferencias(bigint),public.r200_pago_boleto(text,text,text) from public,anon,authenticated;
grant execute on function public.r200_cuenta_transferencia(text,text,text),public.r200_transferencias(bigint) to authenticated;
grant execute on function public.r200_pago_boleto(text,text,text) to anon,authenticated;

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
   or (e.tipo='cancelada_por_pasajero' and r.estado='cancelada' and r.cancelada_por is null)
   or (e.tipo='transferencia_reportada' and exists(select 1 from r200_privado.pagos_transferencia p where p.reservacion_id=r.id and p.rastreo is not null and p.confirmado_at is null)))) then update r200_privado.push_eventos set estado='omitido' where id=e.id; return jsonb_build_object('skip',true); end if;
 destinos:=public.r200_push_destinos(e.usuario_id);
 if jsonb_array_length(destinos)=0 then update r200_privado.push_eventos set estado='omitido' where id=e.id; return jsonb_build_object('skip',true); end if;
 update r200_privado.push_eventos set estado='procesando',lock_hasta=now()+interval '1 minute' where id=e.id;
 return jsonb_build_object('destinos',destinos,'eventId',e.id,'tipo',e.tipo);
end $function$;
