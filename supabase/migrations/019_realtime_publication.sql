-- ============================================================================
-- Pirra - Publicación Supabase Realtime e identidad de réplica (019_realtime_publication.sql)
-- 1. Configura REPLICA IDENTITY FULL en `public.bets`, `public.wagers`,
--    `public.bet_reactions` y `public.group_members` para que los eventos
--    UPDATE y DELETE incluyan la fila previa completa y permitan evaluar
--    filtros como `group_id=eq.<uuid>` también en borrados.
-- 2. Añade de forma idempotente dichas tablas a la publicación
--    `supabase_realtime` comprobando antes `pg_publication_tables`.
-- ============================================================================

-- 1. Identidad de réplica completa para soportar filtros por columna y borrados en Realtime
alter table public.bets replica identity full;
alter table public.wagers replica identity full;
alter table public.bet_reactions replica identity full;
alter table public.group_members replica identity full;

-- 2. Inclusión idempotente en la publicación `supabase_realtime`
do $$
declare
  v_table text;
begin
  if not exists (
    select 1
    from pg_publication
    where pubname = 'supabase_realtime'
  ) then
    create publication supabase_realtime;
  end if;

  foreach v_table in array array['bets', 'wagers', 'bet_reactions', 'group_members']
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = v_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    end if;
  end loop;
end;
$$;
