-- ============================================================================
-- Pirra - Conteo de participantes sin spoiler (002_bet_participant_counts.sql)
-- Devuelve el número total de participantes por apuesta de un grupo sin revelar
-- qué opción eligió cada usuario ni cuánto apostó.
-- ============================================================================

create or replace function public.get_group_bet_participant_counts(
  p_group_id uuid
)
returns table (
  bet_id uuid,
  participant_count integer
)
language sql
security definer
stable
set search_path = public
as $$
  select
    b.id as bet_id,
    count(w.id)::integer as participant_count
  from public.bets b
  left join public.wagers w on w.bet_id = b.id
  where b.group_id = p_group_id
    and public.is_group_member(p_group_id)
  group by b.id;
$$;

grant execute on function public.get_group_bet_participant_counts(uuid) to authenticated;
