-- ============================================================================
-- Pirra - Reacciones rápidas en apuestas (004_bet_reactions.sql)
-- 1. Tabla `public.bet_reactions` con unicidad por (bet_id, user_id, emoji)
-- 2. Índices de consulta
-- 3. Políticas RLS para lectura, inserción y borrado por miembros del grupo
-- ============================================================================

-- 1. Tabla de reacciones
create table public.bet_reactions (
  id uuid primary key default gen_random_uuid(),
  bet_id uuid not null references public.bets(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (emoji in ('🔥', '😂', '💀', '🤡')),
  created_at timestamptz not null default now(),
  unique (bet_id, user_id, emoji)
);

-- 2. Índices de rendimiento
create index idx_bet_reactions_bet_id on public.bet_reactions(bet_id);
create index idx_bet_reactions_user_id on public.bet_reactions(user_id);

-- 3. Row Level Security (RLS)
alter table public.bet_reactions enable row level security;

-- Miembros del grupo pueden leer las reacciones de las apuestas de su grupo
create policy "bet_reactions_select_member"
  on public.bet_reactions
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.bets b
      where b.id = bet_reactions.bet_id
        and public.is_group_member(b.group_id)
    )
  );

-- Miembros del grupo pueden insertar sus propias reacciones
create policy "bet_reactions_insert_self_member"
  on public.bet_reactions
  for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.bets b
      where b.id = bet_reactions.bet_id
        and public.is_group_member(b.group_id)
    )
  );

-- Miembros del grupo pueden borrar sus propias reacciones
create policy "bet_reactions_delete_self_member"
  on public.bet_reactions
  for delete
  to authenticated
  using (
    user_id = auth.uid()
    and exists (
      select 1
      from public.bets b
      where b.id = bet_reactions.bet_id
        and public.is_group_member(b.group_id)
    )
  );
