create or replace function public.r200_registro_pasajeros(p_busqueda text default '',p_pagina integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare filtro text:=left(btrim(coalesce(p_busqueda,'')),100);
begin
 if auth.uid() is null or not public.es_administrador() or r200_privado.operador_en_mantenimiento() then
  raise exception using errcode='42501',message='Acceso exclusivo de administración';
 end if;
 return (
 with registros as materialized (
  select p.nombre,u.phone as telefono,u.created_at as registrado_at
  from auth.users u
  left join public.pasajeros p on p.telefono=right(regexp_replace(u.phone,'[^0-9]','','g'),10)
  where u.phone_confirmed_at is not null and coalesce(u.phone,'')<>''
    and not exists(select 1 from public.conductores c where c.usuario_id=u.id)
    and not exists(select 1 from public.administradores a where a.usuario_id=u.id)
 ), filtrados as materialized (
  select * from registros where filtro='' or strpos(lower(coalesce(nombre,'')),lower(filtro))>0
   or (regexp_replace(filtro,'[^0-9]','','g')<>'' and strpos(telefono,regexp_replace(filtro,'[^0-9]','','g'))>0)
 )
 select jsonb_build_object('total',(select count(*) from registros),'encontrados',(select count(*) from filtrados),
  'registros',coalesce((select jsonb_agg(jsonb_build_object('nombre',f.nombre,'telefono',f.telefono) order by f.registrado_at desc,f.telefono) from (
   select * from filtrados order by registrado_at desc,telefono limit 25 offset greatest(coalesce(p_pagina,0),0)::bigint*25
  ) f),'[]'::jsonb))
 );
end $$;
revoke all on function public.r200_registro_pasajeros(text,integer) from public,anon,authenticated;
grant execute on function public.r200_registro_pasajeros(text,integer) to authenticated;