-- ============================================================================
-- Pirra - Suscripciones Web Push (005_push_subscriptions.sql)
-- 1. Tabla `public.push_subscriptions` para almacenar endpoints VAPID por usuario
-- 2. Índice por `user_id`
-- 3. Políticas RLS: cada usuario autenticado solo puede leer, insertar y borrar
--    sus propias suscripciones
-- ============================================================================

-- 1. Tabla de suscripciones Push
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text unique not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

-- 2. Índice de rendimiento
create index idx_push_subscriptions_user_id on public.push_subscriptions(user_id);

-- 3. Row Level Security (RLS)
alter table public.push_subscriptions enable row level security;

-- Cada usuario autenticado solo puede leer sus propias suscripciones
create policy "push_subscriptions_select_own"
  on public.push_subscriptions
  for select
  to authenticated
  using (user_id = auth.uid());

-- Cada usuario autenticado solo puede insertar sus propias suscripciones
create policy "push_subscriptions_insert_own"
  on public.push_subscriptions
  for insert
  to authenticated
  with check (user_id = auth.uid());

-- Cada usuario autenticado solo puede borrar sus propias suscripciones
create policy "push_subscriptions_delete_own"
  on public.push_subscriptions
  for delete
  to authenticated
  using (user_id = auth.uid());
