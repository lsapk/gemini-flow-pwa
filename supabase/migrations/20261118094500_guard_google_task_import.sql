-- Compare the owned task snapshot under a row lock before the existing
-- import and mapping write. Existing clients can keep using google_store.
create function public.google_task_import_guarded(p_user_id uuid, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  local_id uuid;
  hinted_id uuid;
  local_task public.tasks%rowtype;
  snapshot jsonb := p_payload->'local_snapshot';
  imported_due date := (p_payload->'fields'->>'due_date')::date;
  imported_at timestamptz;
begin
  if not p_payload ? 'local_snapshot' then
    raise exception 'Missing task snapshot' using errcode = '22023';
  end if;

  select m.local_task_id into local_id
    from google_private.task_mappings m
    where m.user_id = p_user_id
      and m.google_subject = p_payload->>'subject'
      and m.google_list_id = p_payload->>'list_id'
      and m.google_task_id = p_payload->>'remote_id';

  if local_id is null and coalesce(p_payload->>'local_hint', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    hinted_id := (p_payload->>'local_hint')::uuid;
    if not exists (
      select 1 from google_private.task_mappings m
      where m.user_id = p_user_id
        and m.google_subject = p_payload->>'subject'
        and m.google_list_id = p_payload->>'list_id'
        and m.local_task_id = hinted_id
    ) then
      select t.id into local_id from public.tasks t
      where t.id = hinted_id and t.user_id = p_user_id;
    end if;
  end if;

  if local_id is distinct from (snapshot->>'id')::uuid then
    return null;
  end if;
  if local_id is null then
    return public.google_store('task_import', p_user_id, p_payload);
  end if;

  select t.* into local_task from public.tasks t
    where t.id = local_id and t.user_id = p_user_id
    for update;
  if not found
    or local_task.title is distinct from snapshot->>'title'
    or local_task.description is distinct from snapshot->>'description'
    or local_task.due_date is distinct from (snapshot->>'due_date')::timestamptz
    or local_task.completed is distinct from (snapshot->>'completed')::boolean
  then
    return null;
  end if;

  if not coalesce((p_payload->>'mapping_only')::boolean, false) then
    -- Google Tasks stores a date only. Keep Deepflow's precise time when
    -- the imported date has not changed.
    imported_at := case
      when imported_due = (local_task.due_date at time zone 'UTC')::date
        then local_task.due_date
      else imported_due::timestamp at time zone 'UTC'
    end;
    update public.tasks
      set title = p_payload->'fields'->>'title',
        description = p_payload->'fields'->>'description',
        due_date = imported_at,
        completed = (p_payload->'fields'->>'completed')::boolean,
        updated_at = now()
      where id = local_id and user_id = p_user_id
        and (title, description, due_date, completed) is distinct from (
          p_payload->'fields'->>'title',
          p_payload->'fields'->>'description',
          imported_at,
          (p_payload->'fields'->>'completed')::boolean
        );
  end if;

  return public.google_store('map_save', p_user_id, p_payload || jsonb_build_object('local_id', local_id));
end;
$$;

revoke all on function public.google_task_import_guarded(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.google_task_import_guarded(uuid, jsonb) to service_role;
