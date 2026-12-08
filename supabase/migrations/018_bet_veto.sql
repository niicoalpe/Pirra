-- ============================================================================
-- Pirra - Veto a 1 protagonista y Derechos de Imagen (018_bet_veto.sql)
-- 1. Añade `vetoed_member_ids` (máx. 1 miembro) y `veto_payout` a `public.bets`
-- 2. Actualiza `create_bet` para validar 0 o 1 protagonista vetado perteneciente
--    al grupo y que quede al menos 1 miembro elegible sin vetar
-- 3. Actualiza `place_wager` para impedir apostar al protagonista vetado
-- 4. Actualiza `resolve_bet`:
--    - Permite al miembro vetado resolver la apuesta
--    - Calcula todos los votos completados sobre miembros elegibles (grupo - vetado)
--    - Si hay 1 vetado, ganador válido (sin reembolso) y >= 2 apostantes distintos,
--      abona derechos de imagen como bonus aparte:
--      `GREATEST(15, ROUND(v_total_pot * 0.05)::integer)` y lo guarda en `veto_payout`
-- ============================================================================

-- 1. Columnas y restricciones en `public.bets`
alter table public.bets
  add column if not exists vetoed_member_ids uuid[] not null default '{}'::uuid[],
  add column if not exists veto_payout integer not null default 0;

alter table public.bets
  drop constraint if exists bets_vetoed_member_ids_max_one_chk;

alter table public.bets
  add constraint bets_vetoed_member_ids_max_one_chk
  check (coalesce(array_length(vetoed_member_ids, 1), 0) <= 1);

alter table public.bets
  drop constraint if exists bets_veto_payout_non_negative_chk;

alter table public.bets
  add constraint bets_veto_payout_non_negative_chk
  check (veto_payout >= 0);

-- 2. Actualizar `public.create_bet` con soporte para `p_vetoed_member_ids` (máx. 1)
revoke all on function public.create_bet(uuid, text, text, text, timestamptz, boolean) from public, anon, authenticated, service_role;
drop function if exists public.create_bet(uuid, text, text, text, timestamptz, boolean);

create or replace function public.create_bet(
  p_group_id uuid,
  p_title text,
  p_option_a text,
  p_option_b text,
  p_closes_at timestamptz,
  p_is_daily boolean default false,
  p_vetoed_member_ids uuid[] default '{}'::uuid[]
)
returns public.bets
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_is_daily boolean := coalesce(p_is_daily, false);
  v_veto_count integer := coalesce(array_length(p_vetoed_member_ids, 1), 0);
  v_vetoed_user_id uuid;
  v_final_vetoed_ids uuid[] := '{}'::uuid[];
  v_unvetoed_members_count integer;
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

  if v_veto_count > 1 then
    raise exception 'Solo se puede vetar como máximo a 1 protagonista por apuesta';
  end if;

  select *
    into v_group
    from public.groups
   where id = p_group_id
   for update;

  if not found then
    raise exception 'El grupo no existe';
  end if;

  if v_veto_count = 1 then
    if p_vetoed_member_ids[1] is null then
      raise exception 'El miembro vetado no es válido';
    end if;

    select gm.user_id
      into v_vetoed_user_id
      from public.group_members gm
     where gm.group_id = p_group_id
       and (gm.user_id = p_vetoed_member_ids[1] or gm.id = p_vetoed_member_ids[1])
     limit 1;

    if v_vetoed_user_id is null then
      raise exception 'El protagonista vetado debe pertenecer a este grupo';
    end if;

    select count(*)
      into v_unvetoed_members_count
      from public.group_members gm
     where gm.group_id = p_group_id
       and gm.user_id <> v_vetoed_user_id;

    if v_unvetoed_members_count < 1 then
      raise exception 'Debe quedar al menos 1 miembro sin vetar en el grupo';
    end if;

    v_final_vetoed_ids := array[v_vetoed_user_id];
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
    status,
    vetoed_member_ids,
    veto_payout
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
    'open',
    v_final_vetoed_ids,
    0
  )
  returning * into v_bet;

  return v_bet;
end;
$$;

-- 3. Actualizar `public.place_wager` para bloquear apuestas del protagonista vetado
create or replace function public.place_wager(
  p_bet_id uuid,
  p_option text,
  p_amount integer
)
returns public.wagers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_bet public.bets;
  v_member public.group_members;
  v_wager public.wagers;
begin
  if v_user_id is null then
    raise exception 'Usuario no autenticado';
  end if;

  if p_option not in ('A', 'B') then
    raise exception 'La opción elegida debe ser A o B';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'El importe apostado debe ser mayor que 0';
  end if;

  select *
    into v_bet
    from public.bets
   where id = p_bet_id
   for share;

  if not found then
    raise exception 'La apuesta no existe';
  end if;

  if v_bet.status <> 'open' or now() >= v_bet.closes_at then
    raise exception 'La apuesta está cerrada y ya no admite participaciones';
  end if;

  select *
    into v_member
    from public.group_members
   where group_id = v_bet.group_id
     and user_id = v_user_id
   for update;

  if not found then
    raise exception 'No eres miembro del grupo de esta apuesta';
  end if;

  if v_user_id = any(coalesce(v_bet.vetoed_member_ids, '{}'::uuid[]))
     or v_member.id = any(coalesce(v_bet.vetoed_member_ids, '{}'::uuid[])) then
    raise exception 'Estás vetado en esta apuesta y no puedes empirrarte';
  end if;

  if exists (
    select 1
    from public.wagers
    where bet_id = p_bet_id
      and user_id = v_user_id
  ) then
    raise exception 'Ya has apostado en esta apuesta';
  end if;

  if v_member.balance < p_amount then
    raise exception 'Saldo insuficiente para realizar esta apuesta';
  end if;

  update public.group_members
     set balance = balance - p_amount
   where id = v_member.id;

  insert into public.wagers (
    bet_id,
    user_id,
    chosen_option,
    amount
  )
  values (
    p_bet_id,
    v_user_id,
    p_option,
    p_amount
  )
  returning * into v_wager;

  return v_wager;
end;
$$;

-- 4. Actualizar `public.resolve_bet`:
--    - Mantiene permitido que el miembro vetado pueda resolver la apuesta
--    - Comprueba voto completo sobre miembros elegibles (miembros del grupo - vetado)
--    - Calcula y abona derechos de imagen al vetado como bonus aparte si apostaron >= 2 miembros distintos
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
  v_distinct_bettors integer := 0;
  v_vetoed_target uuid;
  v_image_rights integer := 0;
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

  -- Comprobar si todos los miembros elegibles (miembros actuales menos el vetado) ya han apostado
  select
    exists (
      select 1
      from public.group_members gm
      where gm.group_id = v_bet.group_id
        and not (gm.user_id = any(coalesce(v_bet.vetoed_member_ids, '{}'::uuid[])))
        and not (gm.id = any(coalesce(v_bet.vetoed_member_ids, '{}'::uuid[])))
    )
    and not exists (
      select 1
      from public.group_members gm
      where gm.group_id = v_bet.group_id
        and not (gm.user_id = any(coalesce(v_bet.vetoed_member_ids, '{}'::uuid[])))
        and not (gm.id = any(coalesce(v_bet.vetoed_member_ids, '{}'::uuid[])))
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
    raise exception 'Aún no se puede resolver: debe acabar el tiempo o haber apostado todos los miembros elegibles del grupo';
  end if;

  select coalesce(sum(amount), 0), count(distinct user_id)::integer
    into v_total_wagered, v_distinct_bettors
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

      -- Derechos de imagen: 1 miembro vetado y al menos 2 apostantes distintos (bonus aparte sin restar del bote)
      if coalesce(array_length(v_bet.vetoed_member_ids, 1), 0) = 1
         and v_distinct_bettors >= 2 then
        v_vetoed_target := v_bet.vetoed_member_ids[1];
        v_image_rights := greatest(15, round(v_total_pot * 0.05)::integer);

        update public.group_members gm
           set balance = gm.balance + v_image_rights
         where gm.group_id = v_bet.group_id
           and (gm.user_id = v_vetoed_target or gm.id = v_vetoed_target);

        if not found then
          v_image_rights := 0;
        end if;
      end if;
    else
      -- Reembolso cuando nadie acierta: veto_payout queda en 0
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
         resolved_by = v_user_id,
         veto_payout = v_image_rights
   where id = p_bet_id
  returning * into v_bet;

  return v_bet;
end;
$$;

-- 5. Permisos de ejecución endurecidos
revoke all on function public.create_bet(uuid, text, text, text, timestamptz, boolean, uuid[]) from public, anon;
revoke all on function public.place_wager(uuid, text, integer) from public, anon;
revoke all on function public.resolve_bet(uuid, text, text) from public, anon;

grant execute on function public.create_bet(uuid, text, text, text, timestamptz, boolean, uuid[]) to authenticated, service_role;
grant execute on function public.place_wager(uuid, text, integer) to authenticated, service_role;
grant execute on function public.resolve_bet(uuid, text, text) to authenticated, service_role;
