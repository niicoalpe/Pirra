-- ============================================================================
-- Pirra - Endurecimiento de seguridad RLS, RPCs y Storage (013_security_hardening.sql)
-- 1. Elimina políticas INSERT directas en `group_members` y `groups` (evita
--    unirse a grupos sin código de invitación o saltarse las RPCs oficiales)
-- 2. Valida formato HTTPS en `push_subscriptions.endpoint` y URLs de Storage
--    en `bets.proof_image_url` y `group_members.avatar_url`
-- 3. Endurece buckets `bet-proofs` y `avatars` (límite 5 MB, MIME de imagen,
--    bloqueo de `.list()` público y exigencia de membresía al subir pruebas)
-- 4. Hace 100% aleatorio en servidor el sorteo de `spin_group_stake_chooser`
--    y elimina `set_group_stake_chooser`
-- 5. Revoca ejecución de `PUBLIC`/`anon` en funciones `SECURITY DEFINER`
-- ============================================================================

-- 1. CRÍTICO: Eliminar INSERT directo en `group_members` y `groups`
--    La creación y unión a grupos se realiza exclusivamente mediante
--    `create_group_with_member` y `join_group_by_code`.
drop policy if exists "group_members_insert_self" on public.group_members;
drop policy if exists "groups_insert_authenticated" on public.groups;

-- 2. Validar formato HTTPS en `push_subscriptions.endpoint` y URLs de Storage
alter table public.push_subscriptions
  drop constraint if exists push_subscriptions_endpoint_https_chk;
alter table public.push_subscriptions
  add constraint push_subscriptions_endpoint_https_chk
  check (endpoint ~* '^https://[^\s"''<>]{8,2000}$') not valid;

alter table public.bets
  drop constraint if exists bets_proof_image_url_valid_chk;
alter table public.bets
  add constraint bets_proof_image_url_valid_chk
  check (
    proof_image_url is null
    or (
      char_length(proof_image_url) <= 500
      and proof_image_url ~* '^https://[a-z0-9.-]+/storage/v1/object/public/bet-proofs/[^\s"''<>]+$'
    )
  ) not valid;

alter table public.group_members
  drop constraint if exists group_members_avatar_url_valid_chk;
alter table public.group_members
  add constraint group_members_avatar_url_valid_chk
  check (
    avatar_url is null
    or (
      char_length(avatar_url) <= 500
      and avatar_url ~* '^https://[a-z0-9.-]+/storage/v1/object/public/avatars/[^\s"''<>]+$'
    )
  ) not valid;

-- 3. Endurecer buckets `bet-proofs` y `avatars` en Supabase Storage
--    5 MB máximo y exclusivamente imágenes JPEG, PNG o WebP.
update storage.buckets
   set file_size_limit = 5242880,
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
 where id in ('bet-proofs', 'avatars');

-- 3.1 Bloquear listado público (`.list()`) en `storage.objects`
--     Al tener `public = true` en `storage.buckets`, las URLs públicas exactas
--     `/storage/v1/object/public/...` siguen funcionando sin política SELECT
--     para `public`, evitando que terceros enumeren carpetas y `group_id`s.
drop policy if exists "avatars_public_read" on storage.objects;
drop policy if exists "avatars_owner_select" on storage.objects;
create policy "avatars_owner_select"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "bet_proofs_public_read" on storage.objects;
drop policy if exists "bet_proofs_member_select" on storage.objects;
create policy "bet_proofs_member_select"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'bet-proofs'
    and case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then public.is_group_member(((storage.foldername(name))[1])::uuid)
      else false
    end
  );

-- 3.2 Exigir membresía real al grupo en la carpeta raíz al subir a `bet-proofs`
drop policy if exists "bet_proofs_authenticated_insert" on storage.objects;
drop policy if exists "bet_proofs_member_insert" on storage.objects;
create policy "bet_proofs_member_insert"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'bet-proofs'
    and case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then public.is_group_member(((storage.foldername(name))[1])::uuid)
      else false
    end
  );

-- 4. Ruleta del castigo 100% aleatoria en servidor
--    Se retira `set_group_stake_chooser` y `spin_group_stake_chooser` selecciona
--    en servidor con `order by random() limit 1`, ignorando candidato/apodo del cliente.
do $$
begin
  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'set_group_stake_chooser'
  ) then
    revoke all on function public.set_group_stake_chooser(uuid, uuid) from public, anon, authenticated;
    drop function public.set_group_stake_chooser(uuid, uuid);
  end if;
end
$$;

create or replace function public.spin_group_stake_chooser(
  p_group_id uuid,
  p_candidate_user_id uuid default null,
  p_candidate_nickname text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_group public.groups;
  v_chosen_user_id uuid;
  v_chosen_nickname text;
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
    select left(btrim(gm.nickname), 24)
      into v_chosen_nickname
      from public.group_members gm
     where gm.group_id = p_group_id
       and gm.user_id = v_group.stake_chooser_user_id
     limit 1;

    return jsonb_build_object(
      'chooser_user_id', v_group.stake_chooser_user_id,
      'chooser_nickname', coalesce(v_chosen_nickname, v_group.stake_chooser_nickname),
      'already_chosen', true
    );
  end if;

  -- Selección aleatoria en servidor entre miembros reales del grupo
  select gm.user_id, left(btrim(gm.nickname), 24)
    into v_chosen_user_id, v_chosen_nickname
    from public.group_members gm
   where gm.group_id = p_group_id
   order by random()
   limit 1;

  if v_chosen_user_id is null then
    raise exception 'No hay miembros en este grupo';
  end if;

  update public.groups
     set stake_chooser_user_id = v_chosen_user_id,
         stake_chooser_nickname = v_chosen_nickname
   where id = p_group_id
  returning * into v_group;

  return jsonb_build_object(
    'chooser_user_id', v_group.stake_chooser_user_id,
    'chooser_nickname', v_group.stake_chooser_nickname,
    'already_chosen', false
  );
end;
$$;

-- 4.1 Validar también las URLs dentro de `resolve_bet` y `update_member_profile`
--     con mensajes de error claros antes de tocar la tabla.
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
         proof_image_url = v_clean_proof_url
   where id = p_bet_id
  returning * into v_bet;

  return v_bet;
end;
$$;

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

  if v_clean_avatar_url is not null and (
    char_length(v_clean_avatar_url) > 500
    or v_clean_avatar_url !~* '^https://[a-z0-9.-]+/storage/v1/object/public/avatars/[^\s"''<>]+$'
  ) then
    raise exception 'La URL de la foto de perfil no es válida';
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

-- 5. Revocar ejecución de `PUBLIC`/`anon` en todas las funciones `SECURITY DEFINER`
revoke all on function public.is_group_member(uuid) from public, anon;
revoke all on function public.user_has_wager_on_bet(uuid) from public, anon;
revoke all on function public.get_group_bet_participant_counts(uuid) from public, anon;
revoke all on function public.create_bet(uuid, text, text, text, timestamptz, boolean) from public, anon;
revoke all on function public.place_wager(uuid, text, integer) from public, anon;
revoke all on function public.resolve_bet(uuid, text, text) from public, anon;
revoke all on function public.claim_daily_rescue(uuid) from public, anon;
revoke all on function public.check_and_reset_week(uuid) from public, anon;
revoke all on function public.create_group_with_member(text, text) from public, anon;
revoke all on function public.join_group_by_code(text, text) from public, anon;
revoke all on function public.update_group_stake(uuid, text) from public, anon;
revoke all on function public.update_member_profile(uuid, text, text, text) from public, anon;
revoke all on function public.spin_group_stake_chooser(uuid, uuid, text) from public, anon;

grant execute on function public.is_group_member(uuid) to authenticated, service_role;
grant execute on function public.user_has_wager_on_bet(uuid) to authenticated, service_role;
grant execute on function public.get_group_bet_participant_counts(uuid) to authenticated, service_role;
grant execute on function public.create_bet(uuid, text, text, text, timestamptz, boolean) to authenticated, service_role;
grant execute on function public.place_wager(uuid, text, integer) to authenticated, service_role;
grant execute on function public.resolve_bet(uuid, text, text) to authenticated, service_role;
grant execute on function public.claim_daily_rescue(uuid) to authenticated, service_role;
grant execute on function public.check_and_reset_week(uuid) to authenticated, service_role;
grant execute on function public.create_group_with_member(text, text) to authenticated, service_role;
grant execute on function public.join_group_by_code(text, text) to authenticated, service_role;
grant execute on function public.update_group_stake(uuid, text) to authenticated, service_role;
grant execute on function public.update_member_profile(uuid, text, text, text) to authenticated, service_role;
grant execute on function public.spin_group_stake_chooser(uuid, uuid, text) to authenticated, service_role;
