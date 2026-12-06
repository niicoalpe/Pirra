-- ============================================================================
-- Pirra - Fotos de perfil de miembro (009_member_avatar_photo.sql)
-- 1. Columna opcional `avatar_url` en `public.group_members`
-- 2. Bucket público `avatars` y políticas RLS por carpeta de usuario
-- 3. RPC `update_member_profile` actualizada con `p_avatar_url`
-- ============================================================================

-- 1. Añadir columna `avatar_url` a `public.group_members`
alter table public.group_members
  add column if not exists avatar_url text
  check (avatar_url is null or char_length(avatar_url) <= 500);

-- 2. Bucket público `avatars` en Supabase Storage
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do update
  set public = true;

-- Políticas RLS en `storage.objects` para el bucket `avatars`
drop policy if exists "avatars_public_read" on storage.objects;
create policy "avatars_public_read"
  on storage.objects
  for select
  to public
  using (bucket_id = 'avatars');

drop policy if exists "avatars_owner_insert" on storage.objects;
create policy "avatars_owner_insert"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "avatars_owner_update" on storage.objects;
create policy "avatars_owner_update"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "avatars_owner_delete" on storage.objects;
create policy "avatars_owner_delete"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 3. Actualizar RPC `update_member_profile` para soportar `p_avatar_url`
drop function if exists public.update_member_profile(uuid, text, text);

create or replace function public.update_member_profile(
  p_group_id uuid,
  p_nickname text,
  p_avatar_emoji text default null,
  p_avatar_url text default null
)
returns public.group_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_clean_nickname text := btrim(coalesce(p_nickname, ''));
  v_clean_emoji text := nullif(btrim(coalesce(p_avatar_emoji, '')), '');
  v_clean_avatar_url text := nullif(btrim(coalesce(p_avatar_url, '')), '');
  v_member public.group_members;
begin
  if v_user_id is null then
    raise exception 'Usuario no autenticado';
  end if;

  if not public.is_group_member(p_group_id) then
    raise exception 'No eres miembro de este grupo';
  end if;

  if char_length(v_clean_nickname) < 1 or char_length(v_clean_nickname) > 24 then
    raise exception 'El apodo debe tener entre 1 y 24 caracteres';
  end if;

  if v_clean_emoji is not null and char_length(v_clean_emoji) > 8 then
    raise exception 'El emoji de avatar no puede superar los 8 caracteres';
  end if;

  if v_clean_avatar_url is not null and char_length(v_clean_avatar_url) > 500 then
    raise exception 'La URL de la foto de perfil es demasiado larga';
  end if;

  update public.group_members
     set nickname = v_clean_nickname,
         avatar_emoji = v_clean_emoji,
         avatar_url = v_clean_avatar_url
   where group_id = p_group_id
     and user_id = v_user_id
  returning * into v_member;

  if not found then
    raise exception 'No se encontró tu perfil en este grupo';
  end if;

  return v_member;
end;
$$;

-- 4. Permiso de ejecución para usuarios autenticados
grant execute on function public.update_member_profile(uuid, text, text, text) to authenticated;
