-- ============================================================================
-- Pirra - Resolución abierta a cualquier miembro y avisos al caducar (015_any_member_resolve_bet.sql)
-- 1. Añade `resolved_by` y `expiry_notified_at` a `public.bets`
-- 2. Actualiza `public.resolve_bet` para permitir resolver a cualquier miembro
--    del grupo cuando `now() >= closes_at` O cuando todos los miembros actuales
--    de `public.group_members` ya han apostado (además del creador), guardando
--    `resolved_by = auth.uid()`
-- 3. Revisa y asegura las políticas Storage del bucket `bet-proofs` para que
--    cualquier miembro del grupo pueda subir la foto de prueba al resolver
-- ============================================================================

-- 1. Nuevas columnas en `public.bets`
alter table public.bets
  add column if not exists resolved_by uuid references auth.users(id) on delete set null,
  add column if not exists expiry_notified_at timestamptz;

create index if not exists idx_bets_open_expiry_pending
  on public.bets (closes_at)
  where status = 'open' and expiry_notified_at is null;

-- 2. Actualizar RPC `public.resolve_bet`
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

revoke all on function public.resolve_bet(uuid, text, text) from public, anon;
grant execute on function public.resolve_bet(uuid, text, text) to authenticated, service_role;

-- 3. Revisar y asegurar políticas de Storage para fotos de prueba (`bet-proofs`)
--    Cualquier miembro perteneciente al `group_id` (primera carpeta de la ruta
--    `${group_id}/${bet_id}/...`) puede subir y consultar fotos de prueba, y el
--    autor de la subida puede actualizar o eliminar su propio archivo.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'bet-proofs',
  'bet-proofs',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = true,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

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

drop policy if exists "bet_proofs_owner_update" on storage.objects;
create policy "bet_proofs_owner_update"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'bet-proofs'
    and owner = auth.uid()
    and case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then public.is_group_member(((storage.foldername(name))[1])::uuid)
      else false
    end
  )
  with check (
    bucket_id = 'bet-proofs'
    and owner = auth.uid()
    and case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then public.is_group_member(((storage.foldername(name))[1])::uuid)
      else false
    end
  );

drop policy if exists "bet_proofs_owner_delete" on storage.objects;
create policy "bet_proofs_owner_delete"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'bet-proofs'
    and owner = auth.uid()
  );

-- ============================================================================
-- 4. PROGRAMACIÓN `pg_cron` PARA `check-expired-bets` (EJECUTAR EN SQL EDITOR)
-- ============================================================================
-- Requisitos previos:
--   1. Desplegar la Edge Function sin verificación de JWT de usuario:
--      supabase functions deploy check-expired-bets --no-verify-jwt
--   2. Sustituir <PROJECT_REF> y <CRON_SECRET> antes de ejecutar la sentencia:
--
-- create extension if not exists pg_cron;
-- create extension if not exists pg_net;
--
-- do $$
-- begin
--   if exists (
--     select 1
--     from cron.job
--     where jobname = 'pirra-check-expired-bets'
--   ) then
--     perform cron.unschedule('pirra-check-expired-bets');
--   end if;
-- end
-- $$;
--
-- select cron.schedule(
--   'pirra-check-expired-bets',
--   '*/10 * * * *',
--   $$
--   select net.http_post(
--     url := 'https://<PROJECT_REF>.supabase.co/functions/v1/check-expired-bets',
--     headers := jsonb_build_object(
--       'Content-Type', 'application/json',
--       'Authorization', 'Bearer <CRON_SECRET>'
--     ),
--     body := '{}'::jsonb
--   ) as request_id;
--   $$
-- );
