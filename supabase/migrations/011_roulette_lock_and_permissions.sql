-- ============================================================================
-- Pirra - Bloqueo semanal de ruleta y permiso exclusivo de castigo (011_roulette_lock_and_permissions.sql)
-- 1. Asegura columnas `stake_chooser_user_id` y `stake_chooser_nickname` en `public.groups`
-- 2. RPC atómica `public.spin_group_stake_chooser`: bloquea el primer sorteo de la semana
-- 3. Actualiza `public.set_group_stake_chooser` para respetar también el bloqueo semanal
-- 4. Actualiza `public.update_group_stake` para permitir guardar solo al miembro elegido
-- ============================================================================

-- 1. Asegurar columnas de sorteo semanal en `public.groups`
alter table public.groups
  add column if not exists stake_chooser_user_id uuid references auth.users(id) on delete set null,
  add column if not exists stake_chooser_nickname text
    check (stake_chooser_nickname is null or char_length(btrim(stake_chooser_nickname)) between 1 and 24);

-- 2. RPC atómica para girar la ruleta y fijar (o recuperar) el ganador oficial de la semana
create or replace function public.spin_group_stake_chooser(
  p_group_id uuid,
  p_candidate_user_id uuid,
  p_candidate_nickname text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_group public.groups;
  v_member_nickname text;
  v_clean_nickname text;
begin
  if v_user_id is null then
    raise exception 'Usuario no autenticado';
  end if;

  if not public.is_group_member(p_group_id) then
    raise exception 'No eres miembro de este grupo';
  end if;

  -- Si la semana ya cambió (lunes 00:00 Europe/Madrid), reinicia antes de bloquear
  perform public.check_and_reset_week(p_group_id);

  -- Bloqueo de fila para garantizar atomicidad ante giros simultáneos
  select *
    into v_group
    from public.groups
   where id = p_group_id
   for update;

  if not found then
    raise exception 'El grupo no existe';
  end if;

  -- Si ya hay un elegido esta semana, NO se sobrescribe
  if v_group.stake_chooser_user_id is not null then
    select gm.nickname
      into v_member_nickname
      from public.group_members gm
     where gm.group_id = p_group_id
       and gm.user_id = v_group.stake_chooser_user_id
     limit 1;

    return jsonb_build_object(
      'chooser_user_id', v_group.stake_chooser_user_id,
      'chooser_nickname', coalesce(v_group.stake_chooser_nickname, v_member_nickname),
      'already_chosen', true
    );
  end if;

  -- Validar que el candidato pertenezca al grupo
  select gm.nickname
    into v_member_nickname
    from public.group_members gm
   where gm.group_id = p_group_id
     and gm.user_id = p_candidate_user_id
   limit 1;

  if v_member_nickname is null then
    raise exception 'El miembro candidato no pertenece a este grupo';
  end if;

  v_clean_nickname := left(
    coalesce(nullif(btrim(coalesce(p_candidate_nickname, '')), ''), v_member_nickname),
    24
  );

  update public.groups
     set stake_chooser_user_id = p_candidate_user_id,
         stake_chooser_nickname = v_clean_nickname
   where id = p_group_id
  returning * into v_group;

  return jsonb_build_object(
    'chooser_user_id', v_group.stake_chooser_user_id,
    'chooser_nickname', v_group.stake_chooser_nickname,
    'already_chosen', false
  );
end;
$$;

-- 3. Endurecer `set_group_stake_chooser` previa por retrocompatibilidad sin sobrescribir
create or replace function public.set_group_stake_chooser(
  p_group_id uuid,
  p_chooser_user_id uuid
)
returns public.groups
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_chooser_nickname text;
  v_group public.groups;
begin
  if v_user_id is null then
    raise exception 'Usuario no autenticado';
  end if;

  if not public.is_group_member(p_group_id) then
    raise exception 'No eres miembro de este grupo';
  end if;

  perform public.check_and_reset_week(p_group_id);

  select *
    into v_group
    from public.groups
   where id = p_group_id
   for update;

  if not found then
    raise exception 'El grupo no existe';
  end if;

  if v_group.stake_chooser_user_id is not null then
    return v_group;
  end if;

  select gm.nickname
    into v_chooser_nickname
    from public.group_members gm
   where gm.group_id = p_group_id
     and gm.user_id = p_chooser_user_id
   limit 1;

  if v_chooser_nickname is null then
    raise exception 'El miembro seleccionado no pertenece a este grupo';
  end if;

  update public.groups
     set stake_chooser_user_id = p_chooser_user_id,
         stake_chooser_nickname = v_chooser_nickname
   where id = p_group_id
  returning * into v_group;

  return v_group;
end;
$$;

-- 4. Actualizar `update_group_stake`: si hay elegido en la ruleta, solo esa persona puede guardar
create or replace function public.update_group_stake(
  p_group_id uuid,
  p_stake text
)
returns public.groups
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_clean_stake text := btrim(coalesce(p_stake, ''));
  v_group public.groups;
begin
  if v_user_id is null then
    raise exception 'Usuario no autenticado';
  end if;

  if not public.is_group_member(p_group_id) then
    raise exception 'No eres miembro de este grupo';
  end if;

  if char_length(v_clean_stake) = 0 then
    raise exception 'El pacto semanal no puede estar vacío';
  end if;

  if char_length(v_clean_stake) > 100 then
    raise exception 'El pacto semanal no puede superar los 100 caracteres';
  end if;

  select *
    into v_group
    from public.groups
   where id = p_group_id
   for update;

  if not found then
    raise exception 'El grupo no existe';
  end if;

  if v_group.stake_chooser_user_id is not null
     and v_group.stake_chooser_user_id <> v_user_id then
    raise exception 'Solo % puede elegir el castigo de esta semana',
      coalesce(v_group.stake_chooser_nickname, 'la persona elegida en la ruleta');
  end if;

  update public.groups
     set weekly_stake = v_clean_stake
   where id = p_group_id
  returning * into v_group;

  return v_group;
end;
$$;

-- 5. Permisos de ejecución para usuarios autenticados
grant execute on function public.spin_group_stake_chooser(uuid, uuid, text) to authenticated;
grant execute on function public.set_group_stake_chooser(uuid, uuid) to authenticated;
grant execute on function public.update_group_stake(uuid, text) to authenticated;
