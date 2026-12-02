create table r200_privado.paquetes (
  folio text primary key default ('R200-' || upper(encode(extensions.gen_random_bytes(10), 'hex'))),
  solicitud uuid unique not null,
  origen text not null check (origen in ('Tepic','Mezcales','Puerto Vallarta')),
  destino text not null check (destino in ('Tepic','Mezcales','Puerto Vallarta') and destino <> origen),
  recibe text not null check (char_length(btrim(recibe)) between 1 and 100),
  contacto text not null check (contacto ~ '^[0-9+ ()-]{7,25}$'),
  descripcion text not null check (char_length(btrim(descripcion)) between 1 and 250),
  conductor_id bigint not null references public.conductores(id),
  estado integer not null default 0 check (estado between 0 and 3),
  actualizado timestamptz not null default now()
);
alter table r200_privado.paquetes enable row level security;
revoke all on r200_privado.paquetes from public, anon, authenticated;
create index on r200_privado.paquetes (conductor_id, actualizado desc);
create index on r200_privado.paquetes (actualizado desc);

create function public.r200_rastrear_paquete(p_folio text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('folio', folio, 'origen', origen, 'destino', destino,
    'estado', estado, 'actualizado', actualizado)
  from r200_privado.paquetes where folio = upper(btrim(p_folio));
$$;

create function public.r200_listar_paquetes()
returns setof jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if r200_privado.operador_en_mantenimiento() then
    raise exception using errcode='42501', message='Aplicación en mantenimiento. Intenta más tarde.';
  end if;
  return query
    select to_jsonb(p) - 'solicitud' from r200_privado.paquetes p
    where public.es_administrador() or exists (
      select 1 from public.conductores c
      where c.id = p.conductor_id and c.activo and c.usuario_id = auth.uid()
    )
    order by p.actualizado desc, p.folio limit 100;
end;
$$;

create function public.r200_registrar_paquete(p_solicitud uuid, p_origen text, p_destino text,
  p_recibe text, p_contacto text, p_descripcion text, p_conductor bigint)
returns text language plpgsql security definer set search_path = ''
as $$
declare v_folio text;
begin
  if r200_privado.operador_en_mantenimiento() or not public.es_administrador() then
    raise exception using errcode='42501', message='Solo administración puede registrar paquetes.';
  end if;
  select folio into v_folio from r200_privado.paquetes where solicitud = p_solicitud;
  if found then return v_folio; end if;
  if not exists (select 1 from public.conductores where id = p_conductor and activo) then
    raise exception 'Selecciona un conductor activo.';
  end if;
  insert into r200_privado.paquetes (solicitud, origen, destino, recibe, contacto, descripcion, conductor_id)
  values (p_solicitud, p_origen, p_destino, btrim(p_recibe), btrim(p_contacto), btrim(p_descripcion), p_conductor)
  on conflict (solicitud) do nothing returning folio into v_folio;
  if v_folio is null then
    select folio into v_folio from r200_privado.paquetes where solicitud = p_solicitud;
  end if;
  return v_folio;
end;
$$;

create function public.r200_avanzar_paquete(p_folio text, p_estado integer)
returns integer language plpgsql security definer set search_path = ''
as $$
declare v_estado integer;
begin
  if r200_privado.operador_en_mantenimiento() then
    raise exception using errcode='42501', message='Aplicación en mantenimiento. Intenta más tarde.';
  end if;
  select p.estado into v_estado from r200_privado.paquetes p
  where p.folio = p_folio and (public.es_administrador() or exists (
    select 1 from public.conductores c where c.id = p.conductor_id and c.activo and c.usuario_id = auth.uid()
  )) for update;
  if not found then
    raise exception using errcode='42501', message='No tienes acceso a este paquete.';
  end if;
  if v_estado = p_estado then return v_estado; end if;
  if p_estado is null or p_estado <> v_estado + 1 or p_estado > 3 then
    raise exception 'El estado cambió. Actualiza la lista e inténtalo de nuevo.';
  end if;
  update r200_privado.paquetes set estado=p_estado, actualizado=clock_timestamp() where folio=p_folio;
  return p_estado;
end;
$$;

revoke all on function public.r200_rastrear_paquete(text),
  public.r200_listar_paquetes(), public.r200_registrar_paquete(uuid,text,text,text,text,text,bigint),
  public.r200_avanzar_paquete(text,integer) from public, anon, authenticated;
grant execute on function public.r200_rastrear_paquete(text) to anon, authenticated;
grant execute on function public.r200_listar_paquetes(),
  public.r200_registrar_paquete(uuid,text,text,text,text,text,bigint),
  public.r200_avanzar_paquete(text,integer) to authenticated;
