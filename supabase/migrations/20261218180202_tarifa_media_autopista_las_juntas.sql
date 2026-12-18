-- Extiende la elección de carretera a Las Juntas sin reescribir horarios ni boletos anteriores.
alter table public.horarios drop constraint r200_modalidad_horario;
alter table public.horarios add constraint r200_modalidad_horario check (modalidad is null or (modalidad in ('libre','media') and ((origen='Tepic' and destino in ('Mezcales','Las Juntas, Puerto Vallarta')) or (origen in ('Mezcales','Las Juntas, Puerto Vallarta') and destino='Tepic'))));
CREATE OR REPLACE FUNCTION r200_privado.fijar_tarifa_reserva()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ begin select (case when (h.origen='Tepic' and h.destino='Las Juntas, Puerto Vallarta') or (h.origen='Las Juntas, Puerto Vallarta' and h.destino='Tepic') then 300 else 250 end)+(case when h.modalidad='media' then 50 else 0 end) into new.tarifa_asiento from public.horarios h where h.id=new.horario_id; return new; end; $function$;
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
  elsif modalidad_elegida is not null and modalidad_elegida not in ('libre','media') then raise exception 'Selecciona una carretera válida para la salida %',pos;end if;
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
CREATE OR REPLACE FUNCTION public.r200_horarios_modalidad(p_fecha date, p_origen text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(jsonb_agg(x order by x.hora,x.id),'[]'::jsonb) from (
 select h.id,h.modalidad,(case when h.origen='Las Juntas, Puerto Vallarta' or h.destino='Las Juntas, Puerto Vallarta' then 300 else 250 end)+(case when h.modalidad='media' then 50 else 0 end) tarifa_asiento,h.vehiculo_id,concat_ws(' ',v.marca,v.modelo,v.anio,v.color) vehiculo,c.nombre conductor,h.origen,h.destino,h.fecha,h.punto_encuentro,to_char(h.hora_salida,'HH24:MI') hora,public.r200_salida(h.fecha,h.hora_salida,h.origen) salida,greatest(0,least(4,h.cupos_totales,v.capacidad_pasajeros)-h.cupos_ocupados) disponibles
 from public.horarios h join public.vehiculos v on v.id=h.vehiculo_id left join public.conductores c on c.id=h.conductor_id where h.activo and v.activo and h.fecha=p_fecha and p_origen in ('Tepic','Mezcales','Tepic a Las Juntas','Las Juntas, Puerto Vallarta') and h.origen=(case when p_origen='Tepic a Las Juntas' then 'Tepic' else p_origen end) and h.destino=(case p_origen when 'Tepic' then 'Mezcales' when 'Tepic a Las Juntas' then 'Las Juntas, Puerto Vallarta' else 'Tepic' end) and public.r200_salida(h.fecha,h.hora_salida,h.origen)>statement_timestamp()
 )x;
$function$;
