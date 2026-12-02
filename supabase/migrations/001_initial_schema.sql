-- ============================================================================
-- Pirra - Esquema Inicial (001_initial_schema.sql)
-- Apuestas sociales entre amigos
-- ============================================================================

create extension if not exists "pgcrypto";

-- ============================================================================
-- 1. TABLAS
-- ============================================================================

-- Grupos de amigos
create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) > 0),
  invite_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))
    check (char_length(invite_code) = 6),
  created_by uuid not null references auth.users(id) on delete cascade,
  current_week_start timestamptz not null default date_trunc('week', now()),
  created_at timestamptz not null default now()
);

-- Miembros de cada grupo
create table public.group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  nickname text not null check (char_length(btrim(nickname)) > 0),
  balance integer not null default 1000 check (balance >= 0),
  last_rescue_at timestamptz,
  unique (group_id, user_id)
);

-- Apuestas dentro de un grupo
create table public.bets (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  creator_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) > 0),
  option_a text not null check (char_length(btrim(option_a)) > 0),
  option_b text not null check (char_length(btrim(option_b)) > 0),
  is_daily boolean not null default false,
  bonus_pot integer not null default 0 check (bonus_pot >= 0),
  closes_at timestamptz not null,
  status text not null default 'open' check (status in ('open', 'closed', 'resolved')),
  winner_option text check (winner_option in ('A', 'B')),
  proof_image_url text,
  created_at timestamptz not null default now()
);

-- Posturas / apuestas individuales de cada usuario (wagers)
create table public.wagers (
  id uuid primary key default gen_random_uuid(),
  bet_id uuid not null references public.bets(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  chosen_option text not null check (chosen_option in ('A', 'B')),
  amount integer not null check (amount > 0),
  created_at timestamptz not null default now(),
  unique (bet_id, user_id)
);

-- Historial semanal del grupo (1.º y último de cada semana)
create table public.weekly_history (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  week_start timestamptz not null,
  winner_nickname text not null,
  winner_balance integer not null,
  loser_nickname text not null,
  loser_balance integer not null,
  created_at timestamptz not null default now()
);

-- Índices de rendimiento
create index idx_group_members_group_id on public.group_members(group_id);
create index idx_group_members_user_id on public.group_members(user_id);
create index idx_bets_group_id_status on public.bets(group_id, status);
create index idx_bets_creator_id on public.bets(creator_id);
create index idx_wagers_bet_id on public.wagers(bet_id);
create index idx_wagers_user_id on public.wagers(user_id);
create index idx_weekly_history_group_week on public.weekly_history(group_id, week_start desc);

-- ============================================================================
-- 2. FUNCIONES AUXILIARES PARA RLS (evitan recursión infinita en políticas)
-- ============================================================================

create or replace function public.is_group_member(p_group_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.group_members
    where group_id = p_group_id
      and user_id = auth.uid()
  );
$$;

create or replace function public.user_has_wager_on_bet(p_bet_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.wagers
    where bet_id = p_bet_id
      and user_id = auth.uid()
  );
$$;

grant execute on function public.is_group_member(uuid) to authenticated;
grant execute on function public.user_has_wager_on_bet(uuid) to authenticated;

-- ============================================================================
-- 3. ROW LEVEL SECURITY (RLS)
-- ============================================================================

alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.bets enable row level security;
alter table public.wagers enable row level security;
alter table public.weekly_history enable row level security;

-- Políticas de `groups`
create policy "groups_select_member"
  on public.groups
  for select
  to authenticated
  using (
    public.is_group_member(id)
    or created_by = auth.uid()
  );

create policy "groups_insert_authenticated"
  on public.groups
  for insert
  to authenticated
  with check (created_by = auth.uid());

-- Políticas de `group_members`
create policy "group_members_select_member"
  on public.group_members
  for select
  to authenticated
  using (public.is_group_member(group_id));

create policy "group_members_insert_self"
  on public.group_members
  for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and balance = 1000
    and last_rescue_at is null
  );

-- Políticas de `bets`
create policy "bets_select_member"
  on public.bets
  for select
  to authenticated
  using (public.is_group_member(group_id));

-- Políticas de `wagers` (con REGLA ANTI-SPOILER)
-- Un usuario siempre puede ver su propio wager.
-- Solo puede ver los wagers de otros miembros en un bet_id si:
--   1) Es miembro del grupo de la apuesta, Y
--   2) La apuesta ya está 'resolved' O el usuario ya tiene su propio wager en ese bet_id.
create policy "wagers_select_anti_spoiler"
  on public.wagers
  for select
  to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1
      from public.bets b
      where b.id = wagers.bet_id
        and public.is_group_member(b.group_id)
        and (
          b.status = 'resolved'
          or public.user_has_wager_on_bet(wagers.bet_id)
        )
    )
  );

-- Políticas de `weekly_history`
create policy "weekly_history_select_member"
  on public.weekly_history
  for select
  to authenticated
  using (public.is_group_member(group_id));

-- ============================================================================
-- 4. FUNCIONES RPC (SECURITY DEFINER)
-- ============================================================================

-- 4.1 Crear apuesta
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

  if not v_is_daily then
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

-- 4.2 Realizar apuesta (wager)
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

-- 4.3 Resolver apuesta (reparto parimutuel o devolución sin bonus)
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

  if not (public.is_group_member(v_bet.group_id) or v_bet.creator_id = v_user_id) then
    raise exception 'No tienes permiso para resolver esta apuesta';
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

-- 4.4 Reclamar rescate diario (+150 monedas si balance = 0 y > 24h desde last_rescue_at)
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
  v_member public.group_members;
begin
  if v_user_id is null then
    raise exception 'Usuario no autenticado';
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

-- 4.5 Comprobar cambio de semana, guardar historial y resetear saldos a 1000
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
  v_this_week_start timestamptz := date_trunc('week', now());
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

-- 4.6 Funciones auxiliares de grupo (crear y unirse mediante código de invitación respetando RLS)
create or replace function public.create_group_with_member(
  p_name text,
  p_nickname text
)
returns public.groups
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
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

  loop
    v_attempts := v_attempts + 1;
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

    begin
      insert into public.groups (name, invite_code, created_by)
      values (btrim(p_name), v_code, v_user_id)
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

  insert into public.group_members (group_id, user_id, nickname, balance)
  values (v_group.id, v_user_id, btrim(p_nickname), 1000)
  on conflict (group_id, user_id) do nothing;

  return v_group;
end;
$$;

grant execute on function public.create_bet(uuid, text, text, text, timestamptz, boolean) to authenticated;
grant execute on function public.place_wager(uuid, text, integer) to authenticated;
grant execute on function public.resolve_bet(uuid, text, text) to authenticated;
grant execute on function public.claim_daily_rescue(uuid) to authenticated;
grant execute on function public.check_and_reset_week(uuid) to authenticated;
grant execute on function public.create_group_with_member(text, text) to authenticated;
grant execute on function public.join_group_by_code(text, text) to authenticated;

-- ============================================================================
-- 5. STORAGE: BUCKET PÚBLICO `bet-proofs` Y POLÍTICAS
-- ============================================================================

insert into storage.buckets (id, name, public)
values ('bet-proofs', 'bet-proofs', true)
on conflict (id) do update
  set public = true;

-- Lectura pública de las fotos de prueba
create policy "bet_proofs_public_read"
  on storage.objects
  for select
  to public
  using (bucket_id = 'bet-proofs');

-- Usuarios autenticados pueden subir fotos al bucket `bet-proofs`
create policy "bet_proofs_authenticated_insert"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'bet-proofs');

-- El propietario puede actualizar o borrar sus propias fotos
create policy "bet_proofs_owner_update"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'bet-proofs' and owner = auth.uid())
  with check (bucket_id = 'bet-proofs' and owner = auth.uid());

create policy "bet_proofs_owner_delete"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'bet-proofs' and owner = auth.uid());
