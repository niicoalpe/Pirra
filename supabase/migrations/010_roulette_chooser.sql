-- ============================================================================
-- Pirra - Ruleta del castigo semanal (010_roulette_chooser.sql)
-- 1. Columnas opcionales en `public.groups` para recordar a quién le ha tocado
--    elegir el castigo esta semana (`stake_chooser_user_id`, `stake_chooser_nickname`)
-- 2. RPC `public.set_group_stake_chooser` para miembros del grupo
-- 3. Actualiza `public.check_and_reset_week` para limpiar el elegido al iniciar
--    nueva semana el lunes 00:00 (Europe/Madrid)
-- ============================================================================

-- 1. Columnas opcionales en `public.groups`
alter table public.groups
  add column if not exists stake_chooser_user_id uuid references auth.users(id) on delete set null,
  add column if not exists stake_chooser_nickname text
    check (stake_chooser_nickname is null or char_length(btrim(stake_chooser_nickname)) between 1 and 24);

-- 2. RPC para guardar el miembro elegido en la ruleta del castigo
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

  if not found then
    raise exception 'El grupo no existe';
  end if;

  return v_group;
end;
$$;

-- 3. Actualizar `check_and_reset_week` para limpiar el sorteado al cambiar de semana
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
         stake_chooser_nickname = null
   where id = p_group_id;

  update public.group_members
     set balance = 1000
   where group_id = p_group_id;

  return true;
end;
$$;

-- 4. Permisos de ejecución para usuarios autenticados
grant execute on function public.set_group_stake_chooser(uuid, uuid) to authenticated;
grant execute on function public.check_and_reset_week(uuid) to authenticated;
