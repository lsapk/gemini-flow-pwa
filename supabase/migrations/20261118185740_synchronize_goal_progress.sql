begin;

create schema if not exists private;
revoke all on schema private from public;

create index if not exists subobjectives_goal_owner_idx
  on public.subobjectives (parent_goal_id, user_id);

-- The parent row is the serialization point for concurrent sub-objective changes.
create function private.normalize_goal_progress()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  step_count bigint;
  completed_count bigint;
begin
  select count(*), count(*) filter (where completed)
    into step_count, completed_count
    from public.subobjectives
    where parent_goal_id = new.id and user_id = new.user_id;

  if step_count > 0 then
    new.progress := (100 * completed_count / step_count)::integer;
  elsif tg_op = 'INSERT' then
    new.progress := case when new.completed then 100 else coalesce(new.progress, 0) end;
  elsif new.completed is distinct from old.completed and new.progress is not distinct from old.progress then
    new.progress := case when new.completed then 100 else 0 end;
  end if;

  new.progress := greatest(0, least(100, coalesce(new.progress, 0)));
  new.completed := new.progress = 100;
  return new;
end;
$$;

create trigger normalize_goal_progress
before insert or update of progress, completed on public.goals
for each row execute function private.normalize_goal_progress();

create function private.refresh_goal_progress_from_subobjective()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  previous_goal uuid;
  previous_owner uuid;
  next_goal uuid;
  next_owner uuid;
begin
  if tg_op <> 'INSERT' then
    previous_goal := old.parent_goal_id;
    previous_owner := old.user_id;
  end if;
  if tg_op <> 'DELETE' then
    next_goal := new.parent_goal_id;
    next_owner := new.user_id;
  end if;

  -- Serialize before the goal trigger reads the children, with a consistent lock
  -- order for a move between two parent goals.
  perform 1 from public.goals as g
    where (g.id = previous_goal and g.user_id = previous_owner)
       or (g.id = next_goal and g.user_id = next_owner)
    order by g.id
    for no key update;
  update public.goals as g set progress = 0
    where (g.id = previous_goal and g.user_id = previous_owner)
       or (g.id = next_goal and g.user_id = next_owner);
  return null;
end;
$$;

create trigger refresh_goal_progress_from_subobjective
after insert or delete or update of completed, parent_goal_id, user_id on public.subobjectives
for each row execute function private.refresh_goal_progress_from_subobjective();

update public.goals
  set progress = case when completed then 100 else progress end
  where progress is null or completed is distinct from (progress = 100)
    or progress not between 0 and 100
    or exists (
      select 1 from public.subobjectives
      where parent_goal_id = goals.id and user_id = goals.user_id
    );

revoke execute on function private.normalize_goal_progress() from public;
revoke execute on function private.refresh_goal_progress_from_subobjective() from public;

commit;
