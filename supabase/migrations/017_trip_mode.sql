-- ============================================================================
-- Pirra - Modo Viaje (017_trip_mode.sql)
-- 1. Añade `mode` ('weekly' | 'trip') y `trip_ends_at` a `public.groups`
-- 2. Trigger y constraint para garantizar `trip_ends_at` obligatorio y futuro
--    al crear/configurar un grupo en modo 'trip' sin bloquear updates futuros
-- 3. Actualiza `create_group_with_member` y `join_group_by_code` para Modo Viaje
-- 4. Actualiza `check_and_reset_week`, `spin_group_stake_chooser`,
--    `update_group_stake` y `claim_daily_rescue` para ciclo único sin reset los lunes
-- 5. Actualiza `create_bet` (bloqueo tras `trip_ends_at` y ajuste automático con
--    `LEAST(p_closes_at, trip_ends_at)`) y `resolve_bet` (permite resolver
--    apuestas pendientes incluso después de `trip_ends_at`)
-- ============================================================================

-- 1. Columnas de Modo Viaje en `public.groups`
alter table public.groups
  add column if not exists mode text not null default 'weekly',
  add column if not exists trip_ends_at timestamptz;

alter table public.groups
  drop constraint if exists groups_mode_chk;

alter table public.groups
  add constraint groups_mode_chk
  check (mode in ('weekly', 'trip'));

alter table public.groups
  drop constraint if exists groups_trip_mode_ends_at_chk;

alter table public.groups
  add constraint groups_trip_mode_ends_at_chk
  check (
    (mode = 'weekly' and trip_ends_at is null)
    or (mode = 'trip' and trip_ends_at is not null and trip_ends_at > created_at)
  );

create index if not exists idx_groups_mode_trip_ends_at
  on public.groups (mode, trip_ends_at);

-- 2. Trigger para exigir `trip_ends_at > now()` al insertar o modificar el modo/fin de viaje
create or replace function public.enforce_group_trip_mode_dates()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.mode = 'weekly' then
    if new.trip_ends_at is not null then
      raise exception 'Los grupos semanales no pueden tener fecha de fin de viaje';
    end if;
    return new;
  end if;

  if new.mode = 'trip' then
    if new.trip_ends_at is null then
      raise exception 'La fecha de fin del viaje es obligatoria en Modo Viaje';
    end if;

    if tg_op = 'INSERT'
       or new.mode is distinct from old.mode
       or new.trip_ends_at is distinct from old.trip_ends_at then
      if new.trip_ends_at <= now() then
        raise exception 'La fecha de fin del viaje debe estar en el futuro';
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_groups_enforce_trip_mode_dates on public.groups;

create trigger trg_groups_enforce_trip_mode_dates
  before insert or update of mode, trip_ends_at
  on public.groups
  for each row
  execute function public.enforce_group_trip_mode_dates();

-- 3. Crear grupo con miembro soportando Modo Semanal y Modo Viaje
revoke all on function public.create_group_with_member(text, text) from public, anon, authenticated, service_role;
drop function if exists public.create_group_with_member(text, text);

create or replace function public.create_group_with_member(
  p_name text,
  p_nickname text,
  p_mode text default 'weekly',
  p_trip_ends_at timestamptz default null
)
returns public.groups
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_mode text := coalesce(nullif(btrim(p_mode), ''), 'weekly');
  v_trip_ends_at timestamptz;
  v_cycle_start timestamptz;
  v_code text;
  v_group public.groups;
  v_attempts integer := 0;
begin
  if v_user_id is null then
    raise exception 'Usuario no autenticado';
  end if;

  if char_length(btrim(coalesce(p_name, ''))) = 0 then
    raise exception 'El nombre del grupo es obligatorio';
  end if;

  if char_length(btrim(coalesce(p_nickname, ''))) = 0 then
    raise exception 'El apodo es obligatorio';
  end if;

  if v_mode not in ('weekly', 'trip') then
    raise exception 'El modo del grupo debe ser weekly o trip';
  end if;

  if v_mode = 'trip' then
    if p_trip_ends_at is null then
      raise exception 'Debes elegir cuándo termina el viaje';
    end if;
    if p_trip_ends_at <= now() then
      raise exception 'La fecha de fin del viaje debe estar en el futuro';
    end if;
    v_trip_ends_at := p_trip_ends_at;
    v_cycle_start := now();
  else
    v_trip_ends_at := null;
    v_cycle_start := date_trunc('week', now() AT TIME ZONE 'Europe/Madrid') AT TIME ZONE 'Europe/Madrid';
  end if;

  loop
    v_attempts := v_attempts + 1;
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

    begin
      insert into public.groups (
        name,
        invite_code,
        created_by,
        current_week_start,
        mode,
        trip_ends_at
      )
      values (
        btrim(p_name),
        v_code,
        v_user_id,
        v_cycle_start,
        v_mode,
        v_trip_ends_at
      )
      returning * into v_group;
      exit;
    exception
      when unique_violation then
        if v_attempts >= 10 then
          raise exception 'No se pudo generar un código de invitación único';
        end if;
    end;
  end loop;

  insert into public.group_members (group_id, user_id, nickname, balance)
  values (v_group.id, v_user_id, btrim(p_nickname), 1000);

  return v_group;
end;
$$;

-- 3.1 Unirse por código: si el viaje ya terminó, permite reentrar a miembros actuales pero bloquea altas nuevas con 1.000 monedas
create or replace function public.join_group_by_code(
  p_invite_code text,
  p_nickname text
)
returns public.groups
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_group public.groups;
begin
  if v_user_id is null then
    raise exception 'Usuario no autenticado';
  end if;

  if char_length(btrim(coalesce(p_nickname, ''))) = 0 then
    raise exception 'El apodo es obligatorio';
  end if;

  select *
    into v_group
    from public.groups
   where upper(invite_code) = upper(btrim(coalesce(p_invite_code, '')));

  if not found then
    raise exception 'Código de invitación inválido';
  end if;

  if exists (
    select 1
    from public.group_members
    where group_id = v_group.id
      and user_id = v_user_id
  ) then
    return v_group;
  end if;

  if v_group.mode = 'trip'
     and v_group.trip_ends_at is not null
     and now() >= v_group.trip_ends_at then
    raise exception 'Este viaje ya ha terminado y no admite nuevos participantes';
  end if;

  insert into public.group_members (group_id, user_id, nickname, balance)
  values (v_group.id, v_user_id, btrim(p_nickname), 1000)
  on conflict (group_id, user_id) do nothing;

  return v_group;
end;
$$;

-- 4. Reinicio semanal: en grupos con `mode = 'trip'` NUNCA se reinicia saldo, ranking ni ruleta los lunes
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

  -- En Modo Viaje el ciclo es único hasta `trip_ends_at`: no hay reset los lunes
  if v_group.mode = 'trip' then
    return false;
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

-- 4.1 Actualizar pacto / castigo con mensajes adaptados a Modo Viaje o Semanal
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
  v_period_label text;
begin
  if v_user_id is null then
    raise exception 'Usuario no autenticado';
  end if;

  if not public.is_group_member(p_group_id) then
    raise exception 'No eres miembro de este grupo';
  end if;

  if char_length(v_clean_stake) = 0 then
    raise exception 'El pacto del grupo no puede estar vacío';
  end if;

  if char_length(v_clean_stake) > 100 then
    raise exception 'El pacto del grupo no puede superar los 100 caracteres';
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

  v_period_label := case when v_group.mode = 'trip' then 'este viaje' else 'esta semana' end;

  if v_group.stake_chooser_user_id is null then
    raise exception 'Primero hay que tirar la ruleta para decidir quién elige el castigo de %', v_period_label;
  end if;

  if v_group.stake_chooser_user_id <> v_user_id then
    raise exception 'Solo % puede elegir el castigo de %',
      coalesce(v_group.stake_chooser_nickname, 'la persona elegida en la ruleta'),
      v_period_label;
  end if;

  if v_group.stake_locked then
    raise exception 'El castigo de % ya está fijado y no se puede cambiar', v_period_label;
  end if;

  update public.groups
     set weekly_stake = v_clean_stake,
         stake_locked = true
   where id = p_group_id
  returning * into v_group;

  return v_group;
end;
$$;

-- 4.2 Rescate diario: impedir reclamar +150 monedas gratis si el viaje ya terminó
create or replace function public.claim_daily_rescue(
  p_group_id uuid
)
returns public.group_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_group public.groups;
  v_member public.group_members;
begin
  if v_user_id is null then
    raise exception 'Usuario no autenticado';
  end if;

  select *
    into v_group
    from public.groups
   where id = p_group_id
   for share;

  if not found then
    raise exception 'El grupo no existe';
  end if;

  if v_group.mode = 'trip'
     and v_group.trip_ends_at is not null
     and now() >= v_group.trip_ends_at then
    raise exception 'Este viaje ya ha terminado y el rescate diario no está disponible';
  end if;

  select *
    into v_member
    from public.group_members
   where group_id = p_group_id
     and user_id = v_user_id
   for update;

  if not found then
    raise exception 'No eres miembro de este grupo';
  end if;

  if v_member.balance <> 0 then
    raise exception 'Solo puedes reclamar el rescate diario cuando tu saldo es 0';
  end if;

  if v_member.last_rescue_at is not null
     and now() - v_member.last_rescue_at <= interval '24 hours' then
    raise exception 'Debes esperar 24 horas desde tu último rescate diario';
  end if;

  update public.group_members
     set balance = balance + 150,
         last_rescue_at = now()
   where id = v_member.id
  returning * into v_member;

  return v_member;
end;
$$;

-- 5. Crear apuesta:
--    - Si `mode = 'trip'` y `now() >= trip_ends_at`, impide crear nuevas apuestas
--    - Si `mode = 'trip'` y `p_closes_at` supera `trip_ends_at`, recorta automáticamente con `LEAST(p_closes_at, trip_ends_at)`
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
  v_group public.groups;
  v_effective_closes_at timestamptz := p_closes_at;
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

  if p_closes_at is null then
    raise exception 'La fecha de cierre es obligatoria';
  end if;

  select *
    into v_group
    from public.groups
   where id = p_group_id
   for update;

  if not found then
    raise exception 'El grupo no existe';
  end if;

  if v_group.mode = 'trip' then
    if v_group.trip_ends_at is null or now() >= v_group.trip_ends_at then
      raise exception 'Este viaje ya ha terminado y no se pueden crear nuevas apuestas';
    end if;

    v_effective_closes_at := least(p_closes_at, v_group.trip_ends_at);
  end if;

  if v_effective_closes_at <= now() then
    raise exception 'La fecha de cierre debe estar en el futuro';
  end if;

  if v_is_daily then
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
    v_effective_closes_at,
    'open'
  )
  returning * into v_bet;

  return v_bet;
end;
$$;

-- 5.1 Resolver apuesta: permite seguir resolviendo apuestas abiertas incluso después
--     de `trip_ends_at` para poder cerrar el marcador final del viaje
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
  v_clean_proof_url text := nullif(btrim(coalesce(p_proof_url, '')), '');
  v_bet public.bets;
  v_group public.groups;
  v_trip_ended boolean := false;
  v_all_members_wagered boolean := false;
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

  if v_clean_proof_url is not null and (
    char_length(v_clean_proof_url) > 500
    or v_clean_proof_url !~* '^https://[a-z0-9.-]+/storage/v1/object/public/bet-proofs/[^\s"''<>]+$'
  ) then
    raise exception 'La URL de la foto de prueba no es válida';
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

  select *
    into v_group
    from public.groups
   where id = v_bet.group_id
   for share;

  v_trip_ended := (
    v_group.mode = 'trip'
    and v_group.trip_ends_at is not null
    and now() >= v_group.trip_ends_at
  );

  -- Comprobar si todos los miembros actuales del grupo ya han apostado en esta apuesta
  select
    exists (
      select 1
      from public.group_members gm
      where gm.group_id = v_bet.group_id
    )
    and not exists (
      select 1
      from public.group_members gm
      where gm.group_id = v_bet.group_id
        and not exists (
          select 1
          from public.wagers w
          where w.bet_id = p_bet_id
            and w.user_id = gm.user_id
        )
    )
    into v_all_members_wagered;

  if v_bet.creator_id <> v_user_id
     and v_bet.status <> 'closed'
     and now() < v_bet.closes_at
     and not v_trip_ended
     and not v_all_members_wagered then
    raise exception 'Aún no se puede resolver: debe acabar el tiempo o haber apostado todos los miembros del grupo';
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
      v_total_pot := v_total_wagered + coalesce(v_bet.bonus_pot, 0);

      update public.group_members gm
         set balance = gm.balance + floor((w.amount::numeric * v_total_pot::numeric) / v_winning_pool::numeric)::integer
        from public.wagers w
       where w.bet_id = p_bet_id
         and w.chosen_option = p_winner_option
         and gm.group_id = v_bet.group_id
         and gm.user_id = w.user_id;
    else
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
         proof_image_url = v_clean_proof_url,
         resolved_by = v_user_id
   where id = p_bet_id
  returning * into v_bet;

  return v_bet;
end;
$$;

-- 6. Permisos de ejecución endurecidos (siguiendo 013_security_hardening.sql)
revoke all on function public.create_group_with_member(text, text, text, timestamptz) from public, anon;
revoke all on function public.join_group_by_code(text, text) from public, anon;
revoke all on function public.check_and_reset_week(uuid) from public, anon;
revoke all on function public.update_group_stake(uuid, text) from public, anon;
revoke all on function public.claim_daily_rescue(uuid) from public, anon;
revoke all on function public.create_bet(uuid, text, text, text, timestamptz, boolean) from public, anon;
revoke all on function public.resolve_bet(uuid, text, text) from public, anon;

grant execute on function public.create_group_with_member(text, text, text, timestamptz) to authenticated, service_role;
grant execute on function public.join_group_by_code(text, text) to authenticated, service_role;
grant execute on function public.check_and_reset_week(uuid) to authenticated, service_role;
grant execute on function public.update_group_stake(uuid, text) to authenticated, service_role;
grant execute on function public.claim_daily_rescue(uuid) to authenticated, service_role;
grant execute on function public.create_bet(uuid, text, text, text, timestamptz, boolean) to authenticated, service_role;
grant execute on function public.resolve_bet(uuid, text, text) to authenticated, service_role;
