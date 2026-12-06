-- ============================================================================
-- Pirra - Alineación horaria Europe/Madrid (006_fix_timezone_week_reset.sql)
-- 1. Ajusta el valor por defecto de `public.groups.current_week_start` a Europe/Madrid
-- 2. Actualiza `public.check_and_reset_week` para cortar la semana el lunes 00:00 (Europe/Madrid)
-- 3. Actualiza `public.create_bet` para validar 1 Apuesta del Día por día natural en Europe/Madrid
-- ============================================================================

-- 1. Alinear el inicio de semana por defecto en nuevos grupos a Europe/Madrid
alter table public.groups
  alter column current_week_start
  set default (date_trunc('week', now() AT TIME ZONE 'Europe/Madrid') AT TIME ZONE 'Europe/Madrid');

-- 2. Actualizar `check_and_reset_week` usando Europe/Madrid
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
     set current_week_start = v_this_week_start
   where id = p_group_id;

  update public.group_members
     set balance = 1000
   where group_id = p_group_id;

  return true;
end;
$$;

-- 3. Actualizar `create_bet` con límite diario evaluado en Europe/Madrid
create or replace function public.create_bet(
  p_group_id uuid,
  p_title text,
  p_option_a text,
  p_option_b text,
  p_closes_at timestamptz,
  p_is_daily boolean default false
)
returns public.bets
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_is_daily boolean := coalesce(p_is_daily, false);
  v_open_bets_count integer;
  v_bonus_pot integer;
  v_bet public.bets;
begin
  if v_user_id is null then
    raise exception 'Usuario no autenticado';
  end if;

  if not public.is_group_member(p_group_id) then
    raise exception 'No eres miembro de este grupo';
  end if;

  if char_length(btrim(coalesce(p_title, ''))) = 0 then
    raise exception 'El título de la apuesta es obligatorio';
  end if;

  if char_length(btrim(coalesce(p_option_a, ''))) = 0
     or char_length(btrim(coalesce(p_option_b, ''))) = 0 then
    raise exception 'Ambas opciones son obligatorias';
  end if;

  if p_closes_at <= now() then
    raise exception 'La fecha de cierre debe estar en el futuro';
  end if;

  if v_is_daily then
    -- Bloqueamos la fila del grupo para evitar condiciones de carrera simultáneas
    perform 1
      from public.groups
     where id = p_group_id
     for update;

    if exists (
      select 1
        from public.bets
       where group_id = p_group_id
         and is_daily = true
         and date_trunc('day', created_at AT TIME ZONE 'Europe/Madrid') =
             date_trunc('day', now() AT TIME ZONE 'Europe/Madrid')
    ) then
      raise exception 'Ya existe una Apuesta del Día hoy en este grupo';
    end if;
  else
    select count(*)
      into v_open_bets_count
      from public.bets
     where group_id = p_group_id
       and creator_id = v_user_id
       and status = 'open'
       and is_daily = false;

    if v_open_bets_count >= 2 then
      raise exception 'No puedes tener más de 2 apuestas abiertas simultáneamente en este grupo';
    end if;
  end if;

  v_bonus_pot := case when v_is_daily then 200 else 0 end;

  insert into public.bets (
    group_id,
    creator_id,
    title,
    option_a,
    option_b,
    is_daily,
    bonus_pot,
    closes_at,
    status
  )
  values (
    p_group_id,
    v_user_id,
    btrim(p_title),
    btrim(p_option_a),
    btrim(p_option_b),
    v_is_daily,
    v_bonus_pot,
    p_closes_at,
    'open'
  )
  returning * into v_bet;

  return v_bet;
end;
$$;

-- 4. Permisos de ejecución para usuarios autenticados
grant execute on function public.check_and_reset_week(uuid) to authenticated;
grant execute on function public.create_bet(uuid, text, text, text, timestamptz, boolean) to authenticated;
