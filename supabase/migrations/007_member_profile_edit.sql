-- ============================================================================
-- Pirra - Edición de perfil de miembro (007_member_profile_edit.sql)
-- 1. Columna opcional `avatar_emoji` en `public.group_members` (máx. 8 caracteres)
-- 2. RPC `update_member_profile` para actualizar apodo y emoji en el grupo
-- ============================================================================

-- 1. Añadir columna `avatar_emoji` a `public.group_members`
alter table public.group_members
  add column if not exists avatar_emoji text
  check (avatar_emoji is null or char_length(avatar_emoji) <= 8);

-- 2. RPC para actualizar el perfil del miembro autenticado en un grupo
create or replace function public.update_member_profile(
  p_group_id uuid,
  p_nickname text,
  p_avatar_emoji text default null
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

  update public.group_members
     set nickname = v_clean_nickname,
         avatar_emoji = v_clean_emoji
   where group_id = p_group_id
     and user_id = v_user_id
  returning * into v_member;

  if not found then
    raise exception 'No se encontró tu perfil en este grupo';
  end if;

  return v_member;
end;
$$;

-- 3. Permiso de ejecución para usuarios autenticados
grant execute on function public.update_member_profile(uuid, text, text) to authenticated;
