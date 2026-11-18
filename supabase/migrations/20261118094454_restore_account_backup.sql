begin;

create function public.restore_account_backup(p_backup jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  account uuid := auth.uid();
  original_owner text := p_backup->>'source_user_id';
  group_spec record;
  items jsonb;
  item jsonb;
  original_id uuid;
  target_id uuid;
  reference_name text;
  reference_id uuid;
  reference_table text;
  owned_reference boolean;
  columns_sql text;
  values_sql text;
  added integer;
  inserted integer := 0;
  seen integer := 0;
  new_tasks jsonb := '{}'::jsonb;
begin
  if account is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if jsonb_typeof(p_backup) is distinct from 'object'
    or p_backup->>'format' is distinct from 'deepflow-account'
    or p_backup->>'version' is distinct from '1'
    or pg_column_size(p_backup) > 4 * 1024 * 1024 then
    raise exception 'Invalid Deepflow backup' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(account::text, 8311));

  for group_spec in
    select * from (values
      ('goals',p_backup->'goals','title,description,target_date,completed,progress,category,created_at,updated_at,is_archived,sort_order'),
      ('tasks',p_backup->'tasks','title,description,due_date,completed,priority,created_at,updated_at,sort_order,linked_goal_id,repeat_interval,reminder_at,repeat_anchor_day'),
      ('habits',p_backup->'habits','title,description,frequency,streak,target,category,last_completed_at,created_at,updated_at,sort_order,is_archived,linked_goal_id,days_of_week'),
      ('habit_completions',p_backup->'habit_completions','habit_id,completed_date,created_at'),
      ('subtasks',p_backup->'subtasks','parent_task_id,title,description,completed,created_at,updated_at,sort_order,priority'),
      ('subobjectives',p_backup->'subobjectives','parent_goal_id,title,description,completed,created_at,updated_at,sort_order'),
      ('journal_entries',p_backup->'journal_entries','title,content,mood,tags,created_at,updated_at'),
      ('daily_reflections',p_backup->'daily_reflections','question,answer,created_at'),
      ('focus_sessions',p_backup->'focus_sessions','title,duration,started_at,completed_at,created_at,updated_at'),
      ('student_modules',p_backup#>'{student,modules}','semester_key,name,code,ects,coefficient'),
      ('student_assessments',p_backup#>'{student,assessments}','module_id,title,weight,grade'),
      ('student_deadlines',p_backup#>'{student,deadlines}','semester_key,title,kind,due_at,location,notes,completed,linked_task_id'),
      ('student_calendar_events',p_backup#>'{student,calendar_events}','semester_key,source_key,uid,recurrence_id,title,location,description,starts_at,ends_at,all_day,status,sequence,version_at'),
      ('student_profiles', case when jsonb_typeof(p_backup#>'{student,profile}') = 'object' then jsonb_build_array(p_backup#>'{student,profile}') end,
        'institution,degree,study_year,academic_year,semester')
    ) as specification(table_name,records,fields)
  loop
    items := coalesce(group_spec.records, '[]'::jsonb);
    if jsonb_typeof(items) is distinct from 'array' then
      raise exception 'Invalid backup section' using errcode = '22023';
    end if;
    seen := seen + jsonb_array_length(items);
    if seen > 20000 then raise exception 'Too many records'; end if;

    for item in select value from jsonb_array_elements(items)
    loop
      if jsonb_typeof(item) is distinct from 'object' then
        raise exception 'Invalid backup item' using errcode = '22023';
      end if;
      item := item || jsonb_build_object('user_id',account);
      if group_spec.table_name <> 'student_profiles' then
        original_id := (item->>'id')::uuid;
        if original_id is null then raise exception 'Missing record ID'; end if;
        target_id := case when original_owner = account::text then original_id
          else md5(account::text || ':' || group_spec.table_name || ':' || original_id)::uuid end;
        item := item || jsonb_build_object('id',target_id);
      end if;

      foreach reference_name in array array[
        'linked_goal_id','parent_goal_id','parent_task_id','habit_id','module_id','linked_task_id'
      ] loop
        if reference_name = any(string_to_array(group_spec.fields,',')) and item->>reference_name is not null then
          reference_id := (item->>reference_name)::uuid;
          reference_table := case reference_name
            when 'linked_goal_id' then 'goals' when 'parent_goal_id' then 'goals'
            when 'habit_id' then 'habits' when 'module_id' then 'student_modules' else 'tasks'
          end;
          if original_owner is distinct from account::text then
            reference_id := md5(account::text || ':' || reference_table || ':' || reference_id)::uuid;
          end if;
          execute format('select exists(select 1 from public.%I where id=$1 and user_id=$2)',reference_table)
            into owned_reference using reference_id,account;
          if not owned_reference then
            raise exception 'Backup reference is missing' using errcode = '22023';
          end if;
          item := item || jsonb_build_object(reference_name,reference_id);
        end if;
      end loop;

      select string_agg(format('%I',field),','),string_agg(format('record.%I',field),',')
        into columns_sql,values_sql
        from unnest(string_to_array(group_spec.fields || ',user_id' ||
          case group_spec.table_name when 'student_profiles' then '' else ',id' end,',')) field
        where item ? field;
      execute format(
        'insert into public.%1$I (%2$s) select %3$s from jsonb_populate_record(null::public.%1$I,$1) record on conflict do nothing',
        group_spec.table_name,columns_sql,values_sql
      ) using item;
      get diagnostics added = row_count;
      inserted := inserted + added;
      if added = 1 and group_spec.table_name = 'tasks' then
        new_tasks := new_tasks || jsonb_build_object(target_id::text,
          jsonb_build_object('parent',item->>'parent_task_id','previous',item->>'repeated_from'));
      end if;
    end loop;
  end loop;

  -- Tasks may refer to another task anywhere in the backup. Resolve only new
  -- rows after all task IDs exist, and require the referenced rows to be owned.
  for target_id,item in select key::uuid,value from jsonb_each(new_tasks)
  loop
    if item->>'parent' is not null or item->>'previous' is not null then
      update public.tasks set
        parent_task_id = (select id from public.tasks where user_id = account and id =
          case when original_owner = account::text then (item->>'parent')::uuid
            else md5(account::text || ':tasks:' || (item->>'parent')::uuid)::uuid end),
        repeated_from = (select id from public.tasks where user_id = account and id =
          case when original_owner = account::text then (item->>'previous')::uuid
            else md5(account::text || ':tasks:' || (item->>'previous')::uuid)::uuid end)
      where id = target_id and user_id = account;
    end if;
  end loop;
  return jsonb_build_object('inserted',inserted,'skipped',seen-inserted);
end;
$$;

revoke all on function public.restore_account_backup(jsonb) from public, anon;
grant execute on function public.restore_account_backup(jsonb) to authenticated;
commit;
