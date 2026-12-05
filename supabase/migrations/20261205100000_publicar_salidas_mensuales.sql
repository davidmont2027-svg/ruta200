create function public.r200_publicar_salidas_mensuales(
  p_conductor bigint,
  p_salidas jsonb,
  p_origen text,
  p_asientos integer,
  p_encuentro text
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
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
      resultado := public.r200_publicar_viaje(
        p_conductor, (salida->>'fecha')::date, (salida->>'hora')::time,
        p_origen, p_asientos, p_encuentro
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

revoke all on function public.r200_publicar_salidas_mensuales(bigint,jsonb,text,integer,text) from public, anon;
grant execute on function public.r200_publicar_salidas_mensuales(bigint,jsonb,text,integer,text) to authenticated;
