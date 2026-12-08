-- ============================================================================
-- Pirra - Salir del grupo y Eliminar grupo (016_leave_and_delete_group.sql)
-- 1. Añade `joined_at` a `public.group_members` para ordenar por antigüedad en
--    el traspaso automático de liderazgo (`public.groups.created_by`)
-- 2. RPC `public.leave_group(p_group_id uuid)`:
--    - Permite salir a cualquier miembro sin borrar su historial global ni
--      romper claves foráneas de apuestas pasadas
--    - Si no quedan miembros, elimina el grupo y sus dependencias
--    - Si sale el líder y quedan miembros, traspasa `groups.created_by` al
--      miembro más antiguo (`joined_at asc, id asc`)
-- 3. RPC `public.delete_group(p_group_id uuid)`:
--    - Exclusiva para el líder actual (`groups.created_by = auth.uid()`)
--    - Elimina de forma atómica el grupo y todas sus filas dependientes
-- ============================================================================

-- 1. Antigüedad de membresía para traspaso determinista de liderazgo
alter table public.group_members
  add column if not exists joined_at timestamptz not null default now();

update public.group_members gm
   set joined_at = g.created_at
  from public.groups g
 where g.id = gm.group_id
   and g.created_by = gm.user_id
   and gm.joined_at > g.created_at;

create index if not exists idx_group_members_group_joined_at
  on public.group_members (group_id, joined_at asc, id asc);

-- 2. RPC: Salir del grupo (con traspaso de liderazgo o borrado si queda vacío)
create or replace function public.leave_group(
  p_group_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_group public.groups;
  v_is_leader boolean;
  v_new_leader_id uuid;
begin
  if v_user_id is null then
    raise exception 'Usuario no autenticado';
  end if;

  if p_group_id is null then
    raise exception 'El identificador del grupo es obligatorio';
  end if;

  -- Bloquear la fila del grupo para serializar salidas simultáneas
  select *
    into v_group
    from public.groups
   where id = p_group_id
   for update;

  if not found then
    raise exception 'El grupo no existe';
  end if;

  if not exists (
    select 1
    from public.group_members
    where group_id = p_group_id
      and user_id = v_user_id
  ) then
    raise exception 'No eres miembro de este grupo';
  end if;

  v_is_leader := (v_group.created_by = v_user_id);

  -- Eliminar únicamente la membresía en este grupo (preserva apuestas/wagers históricos)
  delete from public.group_members
   where group_id = p_group_id
     and user_id = v_user_id;

  -- Buscar el miembro restante más antiguo por `joined_at asc`
  select gm.user_id
    into v_new_leader_id
    from public.group_members gm
   where gm.group_id = p_group_id
   order by gm.joined_at asc, gm.id asc
   limit 1;

  -- Si no queda ningún miembro, eliminar el grupo y todas sus dependencias
  if v_new_leader_id is null then
    delete from public.bet_reactions
     where bet_id in (
       select id from public.bets where group_id = p_group_id
     );

    delete from public.wagers
     where bet_id in (
       select id from public.bets where group_id = p_group_id
     );

    delete from public.bets
     where group_id = p_group_id;

    delete from public.weekly_history
     where group_id = p_group_id;

    delete from public.group_members
     where group_id = p_group_id;

    delete from public.groups
     where id = p_group_id;

    return jsonb_build_object(
      'action', 'group_deleted',
      'new_leader_id', null
    );
  end if;

  -- Si quien salió era el líder y quedan miembros, traspasar liderazgo en `groups.created_by`
  if v_is_leader then
    update public.groups
       set created_by = v_new_leader_id,
           stake_chooser_user_id = case
             when stake_chooser_user_id = v_user_id and not coalesce(stake_locked, false)
               then null
             else stake_chooser_user_id
           end,
           stake_chooser_nickname = case
             when stake_chooser_user_id = v_user_id and not coalesce(stake_locked, false)
               then null
             else stake_chooser_nickname
           end
     where id = p_group_id;

    return jsonb_build_object(
      'action', 'left_and_transferred',
      'new_leader_id', v_new_leader_id
    );
  end if;

  -- Si un miembro normal era el elegido de la ruleta aún sin fijar castigo, liberar el turno
  if v_group.stake_chooser_user_id = v_user_id
     and not coalesce(v_group.stake_locked, false) then
    update public.groups
       set stake_chooser_user_id = null,
           stake_chooser_nickname = null
     where id = p_group_id;
  end if;

  return jsonb_build_object(
    'action', 'left',
    'new_leader_id', null
  );
end;
$$;

-- 3. RPC: Eliminar grupo (solo líder actual del grupo)
create or replace function public.delete_group(
  p_group_id uuid
)
returns jsonb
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

  if p_group_id is null then
    raise exception 'El identificador del grupo es obligatorio';
  end if;

  select *
    into v_group
    from public.groups
   where id = p_group_id
   for update;

  if not found then
    raise exception 'El grupo no existe';
  end if;

  if v_group.created_by <> v_user_id or not public.is_group_member(p_group_id) then
    raise exception 'Permiso denegado: solo el líder actual del grupo puede eliminarlo';
  end if;

  delete from public.bet_reactions
   where bet_id in (
     select id from public.bets where group_id = p_group_id
   );

  delete from public.wagers
   where bet_id in (
     select id from public.bets where group_id = p_group_id
   );

  delete from public.bets
   where group_id = p_group_id;

  delete from public.weekly_history
   where group_id = p_group_id;

  delete from public.group_members
   where group_id = p_group_id;

  delete from public.groups
   where id = p_group_id;

  return jsonb_build_object(
    'action', 'group_deleted'
  );
end;
$$;

-- 4. Permisos de ejecución (endurecidos siguiendo 013_security_hardening.sql)
revoke all on function public.leave_group(uuid) from public, anon;
revoke all on function public.delete_group(uuid) from public, anon;

grant execute on function public.leave_group(uuid) to authenticated, service_role;
grant execute on function public.delete_group(uuid) to authenticated, service_role;
