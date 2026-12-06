-- ============================================================================
-- Pirra - Bloquear el castigo semanal una vez elegido (012_lock_weekly_stake_once.sql)
-- 1. Añade `stake_locked boolean not null default false` a `public.groups`
-- 2. Actualiza `public.check_and_reset_week` para reiniciar `stake_locked = false`
--    al cambiar de semana (lunes 00:00 Europe/Madrid)
-- 3. Actualiza `public.update_group_stake` para:
--    - Exigir ganador de ruleta (`stake_chooser_user_id is not null`) y
--      `auth.uid() = stake_chooser_user_id`
--    - Rechazar cambios si `stake_locked = true`
--    - Fijar `stake_locked = true` tras guardar con éxito
-- ============================================================================

-- 1. Columna de bloqueo semanal del castigo en `public.groups`
alter table public.groups
  add column if not exists stake_locked boolean not null default false;

-- 2. Actualizar `check_and_reset_week` para reiniciar también `stake_locked = false`
create or replace function public.check_and_reset_week(
  p_group_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_group public.groups;
  v_this_week_start timestamptz := date_trunc('week', now() AT TIME ZONE 'Europe/Madrid') AT TIME ZONE 'Europe/Madrid';
  v_winner_nickname text;
  v_winner_balance integer;
  v_loser_nickname text;
  v_loser_balance integer;
begin
  if v_user_id is null then
    raise exception 'Usuario no autenticado';
  end if;

  if not public.is_group_member(p_group_id) then
    raise exception 'No eres miembro de este grupo';
  end if;

  select *
    into v_group
    from public.groups
   where id = p_group_id
   for update;

  if not found then
    raise exception 'El grupo no existe';
  end if;

  if v_this_week_start <= v_group.current_week_start then
    return false;
  end if;

  select nickname, balance
    into v_winner_nickname, v_winner_balance
    from public.group_members
   where group_id = p_group_id
   order by balance desc, nickname asc, id asc
   limit 1;

  select nickname, balance
    into v_loser_nickname, v_loser_balance
    from public.group_members
   where group_id = p_group_id
   order by balance asc, nickname desc, id desc
   limit 1;

  if v_winner_nickname is not null and v_loser_nickname is not null then
    insert into public.weekly_history (
      group_id,
      week_start,
      winner_nickname,
      winner_balance,
      loser_nickname,
      loser_balance
    )
    values (
      p_group_id,
      v_group.current_week_start,
      v_winner_nickname,
      v_winner_balance,
      v_loser_nickname,
      v_loser_balance
    );
  end if;

  update public.groups
     set current_week_start = v_this_week_start,
         stake_chooser_user_id = null,
         stake_chooser_nickname = null,
         stake_locked = false
   where id = p_group_id;

  update public.group_members
     set balance = 1000
   where group_id = p_group_id;

  return true;
end;
$$;

-- 3. Actualizar `update_group_stake`: solo el ganador puede fijarlo y solo 1 vez por semana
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

  perform public.check_and_reset_week(p_group_id);

  select *
    into v_group
    from public.groups
   where id = p_group_id
   for update;

  if not found then
    raise exception 'El grupo no existe';
  end if;

  if v_group.stake_chooser_user_id is null then
    raise exception 'Primero hay que tirar la ruleta para decidir quién elige el castigo de esta semana';
  end if;

  if v_group.stake_chooser_user_id <> v_user_id then
    raise exception 'Solo % puede elegir el castigo de esta semana',
      coalesce(v_group.stake_chooser_nickname, 'la persona elegida en la ruleta');
  end if;

  if v_group.stake_locked then
    raise exception 'El castigo de esta semana ya está fijado y no se puede cambiar';
  end if;

  update public.groups
     set weekly_stake = v_clean_stake,
         stake_locked = true
   where id = p_group_id
  returning * into v_group;

  return v_group;
end;
$$;

-- 4. Permisos de ejecución para usuarios autenticados
grant execute on function public.check_and_reset_week(uuid) to authenticated;
grant execute on function public.update_group_stake(uuid, text) to authenticated;
