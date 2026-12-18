-- Solo nuevas publicaciones; los horarios anteriores conservan modalidad NULL y las tarifas de boletos no se reescriben.
alter table public.horarios add column modalidad text;
alter table public.horarios add constraint r200_modalidad_horario check (modalidad is null or (modalidad in ('libre','media') and ((origen='Tepic' and destino='Mezcales') or (origen='Mezcales' and destino='Tepic'))));
CREATE OR REPLACE FUNCTION public.r200_crear_rol_modalidad(p_conductor bigint, p_salidas jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.conductores; item jsonb; ids jsonb:='[]'; nuevo bigint; existentes integer:=0; creados integer:=0; pos integer:=0; modalidad_elegida text;
begin
 if r200_privado.operador_en_mantenimiento() then raise exception using errcode='42501',message='Aplicación en mantenimiento. Intenta más tarde.'; end if;
 if auth.uid() is null or not (public.es_administrador() or exists(select 1 from public.conductores owner_driver where owner_driver.id=p_conductor and owner_driver.usuario_id=auth.uid() and owner_driver.activo)) then raise exception 'Solo puedes publicar tu propio rol de salidas'; end if;
 if p_salidas is null or jsonb_typeof(p_salidas)<>'array' then raise exception 'Agrega las salidas del rol'; end if;
 if jsonb_array_length(p_salidas) not between 1 and 100 then raise exception 'Publica de 1 a 100 salidas por operación'; end if;
 select * into c from public.conductores where id=p_conductor and activo;
 if not found or c.vehiculo_id is null then raise exception 'Selecciona un conductor con vehículo'; end if;
 perform 1 from public.vehiculos where id=c.vehiculo_id and activo for update;
 if not found then raise exception 'Vehículo inactivo'; end if;
 for item in select value from jsonb_array_elements(p_salidas) loop
  pos:=pos+1;
  if item->>'origen' is null or item->>'origen' not in ('Tepic','Mezcales','Tepic a Las Juntas','Las Juntas, Puerto Vallarta') or item->>'fecha' is null or item->>'hora' is null then raise exception 'Revisa la salida % del rol',pos; end if;
  modalidad_elegida:=item->>'modalidad';
  if item->>'origen' in ('Tepic','Mezcales') then
   if modalidad_elegida is null or modalidad_elegida not in ('libre','media') then raise exception 'Selecciona la carretera de la salida %',pos;end if;
  elsif modalidad_elegida is not null then raise exception 'La modalidad se aplica solo a Tepic–Mezcales';end if;
  -- Evita duplicar viajes si el usuario reintenta tras perder la respuesta de red.
  select id into nuevo from public.horarios where vehiculo_id=c.vehiculo_id and conductor_id=c.id and activo and fecha=(item->>'fecha')::date and hora_salida=(item->>'hora')::time and origen=(case when (item->>'origen')='Tepic a Las Juntas' then 'Tepic' else (item->>'origen') end) and destino=(case (item->>'origen') when 'Tepic' then 'Mezcales' when 'Tepic a Las Juntas' then 'Las Juntas, Puerto Vallarta' else 'Tepic' end);
  if found then
   if exists(select 1 from public.horarios h where h.id=nuevo and h.modalidad is distinct from modalidad_elegida) then raise exception 'La salida ya existe con otra modalidad; no se modificará';end if;
   existentes:=existentes+1;
  else
   begin
    nuevo:=public.r200_crear_horario(c.vehiculo_id,c.id,(item->>'fecha')::date,(item->>'hora')::time,item->>'origen');
   exception when others then raise exception 'Salida %: %',pos,sqlerrm;
   end;
   update public.horarios set modalidad=modalidad_elegida where id=nuevo;
   creados:=creados+1;
  end if;
  ids:=ids||jsonb_build_array(nuevo);
 end loop;
 return jsonb_build_object('ids',ids,'creadas',creados,'ya_publicadas',existentes);
end $function$;

CREATE OR REPLACE FUNCTION public.r200_publicar_viaje_modalidad(p_conductor bigint, p_fecha date, p_hora time without time zone, p_origen text, p_asientos integer, p_encuentro text, p_modalidad text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare resultado jsonb; nuevo bigint;
begin
 if auth.uid() is null then raise exception 'Inicia sesión para publicar'; end if;
 if p_asientos is null or p_asientos not between 1 and 4 then raise exception 'Publica entre 1 y 4 asientos'; end if;
 if p_encuentro is null or length(btrim(p_encuentro)) not between 3 and 160 then raise exception 'Escribe el punto de encuentro (3 a 160 caracteres)'; end if;
 resultado:=public.r200_crear_rol_modalidad(p_conductor,jsonb_build_array(jsonb_build_object('fecha',p_fecha,'hora',p_hora,'origen',p_origen,'modalidad',p_modalidad)));
 nuevo:=(resultado->'ids'->>0)::bigint;
 if exists(select 1 from public.horarios where id=nuevo and cancelado_at is not null) then raise exception 'Esta salida fue cancelada. Publica otra fecha u hora';end if;
 -- Un reintento nunca restablece lugares que ya se redujeron ni cambia un viaje existente.
 if (resultado->>'creadas')::integer=1 then
  update public.horarios set cupos_totales=p_asientos,punto_encuentro=btrim(p_encuentro) where id=nuevo;
 end if;
 return jsonb_build_object('id',nuevo,'ya_publicado',(resultado->>'ya_publicadas')::integer>0);
end $function$;

CREATE OR REPLACE FUNCTION public.r200_publicar_salidas_modalidad(p_conductor bigint, p_salidas jsonb, p_origen text, p_asientos integer, p_encuentro text, p_modalidad text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  salida jsonb;
  resultado jsonb;
  creadas integer := 0;
  existentes integer := 0;
begin
  if jsonb_typeof(p_salidas) is distinct from 'array' then
    raise exception 'Selecciona las fechas de salida';
  end if;
  if jsonb_array_length(p_salidas) not between 1 and 31 then
    raise exception 'Selecciona entre 1 y 31 salidas';
  end if;
  for salida in
    select value from jsonb_array_elements(p_salidas)
    order by value->>'fecha', value->>'hora'
  loop
    begin
      resultado := public.r200_publicar_viaje_modalidad(
        p_conductor, (salida->>'fecha')::date, (salida->>'hora')::time,
        p_origen, p_asientos, p_encuentro, p_modalidad
      );
    exception when others then
      raise exception '% · %: %', salida->>'fecha', salida->>'hora', sqlerrm using errcode = sqlstate;
    end;
    if (resultado->>'ya_publicado')::boolean then
      existentes := existentes + 1;
    else
      creadas := creadas + 1;
    end if;
  end loop;
  return jsonb_build_object('creadas', creadas, 'ya_publicadas', existentes);
end;
$function$;

CREATE OR REPLACE FUNCTION public.r200_horarios(p_fecha date, p_origen text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(jsonb_agg(x order by x.hora,x.id),'[]'::jsonb) from (
 select h.id,h.vehiculo_id,concat_ws(' ',v.marca,v.modelo,v.anio,v.color) vehiculo,c.nombre conductor,h.origen,h.destino,h.fecha,h.punto_encuentro,to_char(h.hora_salida,'HH24:MI') hora,public.r200_salida(h.fecha,h.hora_salida,h.origen) salida,greatest(0,least(4,h.cupos_totales,v.capacidad_pasajeros)-h.cupos_ocupados) disponibles
 from public.horarios h join public.vehiculos v on v.id=h.vehiculo_id left join public.conductores c on c.id=h.conductor_id where h.activo and h.modalidad is distinct from 'media' and v.activo and h.fecha=p_fecha and p_origen in ('Tepic','Mezcales','Tepic a Las Juntas','Las Juntas, Puerto Vallarta') and h.origen=(case when p_origen='Tepic a Las Juntas' then 'Tepic' else p_origen end) and h.destino=(case p_origen when 'Tepic' then 'Mezcales' when 'Tepic a Las Juntas' then 'Las Juntas, Puerto Vallarta' else 'Tepic' end) and public.r200_salida(h.fecha,h.hora_salida,h.origen)>statement_timestamp()
 )x;
$function$;

CREATE OR REPLACE FUNCTION public.r200_horarios_modalidad(p_fecha date, p_origen text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(jsonb_agg(x order by x.hora,x.id),'[]'::jsonb) from (
 select h.id,h.modalidad,case when h.modalidad='media' or h.origen='Las Juntas, Puerto Vallarta' or h.destino='Las Juntas, Puerto Vallarta' then 300 else 250 end tarifa_asiento,h.vehiculo_id,concat_ws(' ',v.marca,v.modelo,v.anio,v.color) vehiculo,c.nombre conductor,h.origen,h.destino,h.fecha,h.punto_encuentro,to_char(h.hora_salida,'HH24:MI') hora,public.r200_salida(h.fecha,h.hora_salida,h.origen) salida,greatest(0,least(4,h.cupos_totales,v.capacidad_pasajeros)-h.cupos_ocupados) disponibles
 from public.horarios h join public.vehiculos v on v.id=h.vehiculo_id left join public.conductores c on c.id=h.conductor_id where h.activo and v.activo and h.fecha=p_fecha and p_origen in ('Tepic','Mezcales','Tepic a Las Juntas','Las Juntas, Puerto Vallarta') and h.origen=(case when p_origen='Tepic a Las Juntas' then 'Tepic' else p_origen end) and h.destino=(case p_origen when 'Tepic' then 'Mezcales' when 'Tepic a Las Juntas' then 'Las Juntas, Puerto Vallarta' else 'Tepic' end) and public.r200_salida(h.fecha,h.hora_salida,h.origen)>statement_timestamp()
 )x;
$function$;

CREATE OR REPLACE FUNCTION r200_privado.fijar_tarifa_reserva()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ begin select case when h.modalidad='media' or (h.origen='Tepic' and h.destino='Las Juntas, Puerto Vallarta') or (h.origen='Las Juntas, Puerto Vallarta' and h.destino='Tepic') then 300 else 250 end into new.tarifa_asiento from public.horarios h where h.id=new.horario_id; return new; end; $function$;

CREATE OR REPLACE FUNCTION public.r200_ticket_interno(p_id bigint)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('hora_anterior',(select to_char(ch.hora_anterior,'HH24:MI') from r200_privado.cambios_hora_salida ch where ch.horario_id=h.id and ch.cambiado_at>=r.created_at and ch.hora_nueva=h.hora_salida order by ch.id desc limit 1),'viaje_cancelado',h.cancelado_at is not null,'motivo_cancelacion',r.motivo_cancelacion,'cancelada_por_conductor',r.cancelada_por is not null,'conductor',c.nombre,'vehiculo_id',h.vehiculo_id,'modalidad',h.modalidad,'folio',r.folio,'folio_corto',coalesce(
  'R200-'||f.conductor_id||'-'||lpad(f.numero::text,greatest(2,length(f.numero::text)),'0'),
  'R200-B'||r.id),'estado',r.estado,'pasajero',r.nombre_pasajero,'telefono',r.telefono_pasajero,'asientos',r.asientos,'total',r.asientos*r.tarifa_asiento,'origen',h.origen,'destino',h.destino,'fecha',h.fecha,'punto_encuentro',h.punto_encuentro,'hora',to_char(h.hora_salida,'HH24:MI'),'salida',public.r200_salida(h.fecha,h.hora_salida,h.origen),'cancelable_hasta',public.r200_salida(h.fecha,h.hora_salida,h.origen)-interval '30 minutes','vehiculo',concat_ws(' ',v.marca,v.modelo,v.anio,v.color),'creada',r.created_at,'cancelada',r.cancelada_at)
 from public.reservaciones r join public.horarios h on h.id=r.horario_id join public.vehiculos v on v.id=h.vehiculo_id left join public.conductores c on c.id=h.conductor_id left join r200_privado.folios_conductor f on f.reservacion_id=r.id where r.id=p_id;
$function$;
revoke all on function public.r200_crear_rol_modalidad(bigint,jsonb),public.r200_publicar_viaje_modalidad(bigint,date,time,text,integer,text,text),public.r200_publicar_salidas_modalidad(bigint,jsonb,text,integer,text,text),public.r200_horarios_modalidad(date,text) from public,anon,authenticated;
grant execute on function public.r200_crear_rol_modalidad(bigint,jsonb),public.r200_publicar_viaje_modalidad(bigint,date,time,text,integer,text,text),public.r200_publicar_salidas_modalidad(bigint,jsonb,text,integer,text,text) to authenticated;
grant execute on function public.r200_horarios_modalidad(date,text) to anon,authenticated;
