-- ============================================================================
-- Pirra - Pacto semanal editable y mejoras en apuestas (003_weekly_stake_and_fixes.sql)
-- 1. Columna `weekly_stake` en `public.groups`
-- 2. RPC `update_group_stake` para miembros del grupo
-- 3. Validación de 1 Apuesta del Día por día natural en `create_bet`
-- 4. Control de resolución anticipada solo por creador en `resolve_bet`
-- ============================================================================

-- 1. Añadir pacto semanal a `public.groups`
alter table public.groups
  add column if not exists weekly_stake text not null default 'El último paga la ronda 🍻'
  check (char_length(btrim(weekly_stake)) between 1 and 100);

-- 2. RPC para actualizar el pacto semanal del grupo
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

  update public.groups
     set weekly_stake = v_clean_stake
   where id = p_group_id
  returning * into v_group;

  if not found then
    raise exception 'El grupo no existe';
  end if;

  return v_group;
end;
$$;

-- 3. Actualizar `create_bet` con límite de 1 Apuesta del Día por día natural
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
         and date_trunc('day', created_at) = date_trunc('day', now())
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

-- 4. Actualizar `resolve_bet`: antes de `closes_at` solo resuelve el creador; después, cualquier miembro
create or replace function public.resolve_bet(
  p_bet_id uuid,
  p_winner_option text,
  p_proof_url text default null
)
returns public.bets
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_bet public.bets;
  v_total_wagered bigint;
  v_winning_pool bigint;
  v_total_pot bigint;
begin
  if v_user_id is null then
    raise exception 'Usuario no autenticado';
  end if;

  if p_winner_option not in ('A', 'B') then
    raise exception 'La opción ganadora debe ser A o B';
  end if;

  select *
    into v_bet
    from public.bets
   where id = p_bet_id
   for update;

  if not found then
    raise exception 'La apuesta no existe';
  end if;

  if v_bet.status = 'resolved' then
    raise exception 'Esta apuesta ya ha sido resuelta';
  end if;

  if not public.is_group_member(v_bet.group_id) then
    raise exception 'No eres miembro del grupo de esta apuesta';
  end if;

  if now() < v_bet.closes_at and v_bet.creator_id <> v_user_id then
    raise exception 'Solo el creador puede resolver la apuesta antes de su fecha de cierre';
  end if;

  select coalesce(sum(amount), 0)
    into v_total_wagered
    from public.wagers
   where bet_id = p_bet_id;

  select coalesce(sum(amount), 0)
    into v_winning_pool
    from public.wagers
   where bet_id = p_bet_id
     and chosen_option = p_winner_option;

  if v_total_wagered > 0 then
    if v_winning_pool > 0 then
      -- Reparto proporcional parimutuel incluyendo bonus_pot (redondeo hacia abajo)
      v_total_pot := v_total_wagered + coalesce(v_bet.bonus_pot, 0);

      update public.group_members gm
         set balance = gm.balance + floor((w.amount::numeric * v_total_pot::numeric) / v_winning_pool::numeric)::integer
        from public.wagers w
       where w.bet_id = p_bet_id
         and w.chosen_option = p_winner_option
         and gm.group_id = v_bet.group_id
         and gm.user_id = w.user_id;
    else
      -- Nadie acertó: se devuelve el importe apostado a cada participante (sin repartir el bonus)
      update public.group_members gm
         set balance = gm.balance + w.amount
        from public.wagers w
       where w.bet_id = p_bet_id
         and gm.group_id = v_bet.group_id
         and gm.user_id = w.user_id;
    end if;
  end if;

  update public.bets
     set status = 'resolved',
         winner_option = p_winner_option,
         proof_image_url = p_proof_url
   where id = p_bet_id
  returning * into v_bet;

  return v_bet;
end;
$$;

-- 5. Permisos de ejecución para usuarios autenticados
grant execute on function public.update_group_stake(uuid, text) to authenticated;
grant execute on function public.create_bet(uuid, text, text, text, timestamptz, boolean) to authenticated;
grant execute on function public.resolve_bet(uuid, text, text) to authenticated;
