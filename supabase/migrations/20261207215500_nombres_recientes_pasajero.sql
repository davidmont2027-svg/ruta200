create function public.r200_nombres_recientes() returns jsonb
language sql stable security definer set search_path='' as $$
 with recientes as (
  select btrim(r.nombre_pasajero) as nombre,r.id
  from auth.users u
  join public.r200_presencia_confirmaciones v on v.usuario_id=u.id
   and v.telefono=regexp_replace(u.phone,'[^0-9]','','g')
  join public.reservaciones r on r.telefono_pasajero=right(v.telefono,10)
  where u.id=auth.uid() and u.phone_confirmed_at is not null
   and v.telefono ~ '^52[0-9]{10}$'
   and length(btrim(r.nombre_pasajero)) between 2 and 80
  order by r.id desc limit 30
 ), nombres as (
  select distinct on (lower(nombre)) nombre,id
  from recientes order by lower(nombre),id desc
 )
 select coalesce(jsonb_agg(nombre order by id desc),'[]'::jsonb) from nombres;
$$;
revoke all on function public.r200_nombres_recientes() from public,anon;
grant execute on function public.r200_nombres_recientes() to authenticated;
