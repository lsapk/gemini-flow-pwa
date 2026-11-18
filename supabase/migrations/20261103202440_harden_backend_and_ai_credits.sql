-- Corrective migration. Existing application rows and subscription history are preserved.
begin;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to service_role, authenticated;

-- Old privileged RPCs were executable through PUBLIC by default. Trigger execution
-- does not require a caller EXECUTE grant. Re-grant only audited entry points below.
do $$ declare f record; t record; begin
  for f in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosecdef loop
    execute format('revoke all on function %s from public, anon, authenticated', f.signature);
  end loop;
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r','p') loop
    execute format('alter table public.%I enable row level security', t.relname);
  end loop;
  for t in select c.relname, c.relkind from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('v','m') loop
    if t.relkind = 'v' then
      execute format('alter view public.%I set (security_invoker = true)', t.relname);
    else
      execute format('revoke all on public.%I from public, anon, authenticated', t.relname);
    end if;
  end loop;
end $$;

drop trigger if exists setup_admin_user_trigger on auth.users;
create or replace function public.setup_admin_on_user_create() returns trigger language plpgsql security invoker set search_path = '' as $$
begin return new; end $$;
revoke all on function public.setup_admin_on_user_create() from public, anon, authenticated;
create or replace function public.setup_admin_user() returns void language plpgsql security invoker set search_path = '' as $$
begin raise exception 'Administrator bootstrap has been disabled' using errcode = '42501'; end $$;
revoke all on function public.setup_admin_user() from public, anon, authenticated;

create or replace function public.has_role(_user_id uuid, _role text) returns boolean language sql stable security invoker set search_path = '' as $$
  select _user_id = (select auth.uid()) and exists (select 1 from public.user_roles where user_id = _user_id and role::text = _role);
$$;
revoke all on function public.has_role(uuid, text) from public, anon;
grant execute on function public.has_role(uuid, text) to authenticated;
-- The deployed 2026 schema uses TEXT; older installations used an enum.
do $$ begin
  if to_regtype('public.app_role') is not null then
    execute 'create or replace function public.has_role(_user_id uuid, _role public.app_role) returns boolean language sql stable security invoker set search_path = '''' as $body$ select public.has_role(_user_id,_role::text) $body$';
    execute 'revoke all on function public.has_role(uuid, public.app_role) from public, anon';
    execute 'grant execute on function public.has_role(uuid, public.app_role) to authenticated';
  end if;
end $$;
create or replace function public.is_admin() returns boolean language sql stable security invoker set search_path = '' as $$ select public.has_role(auth.uid(),'admin'::text) $$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- No role, subscription, receipt or usage writes are accepted from a browser.
do $$ declare t text; p record; begin
  foreach t in array array['user_roles','subscribers','subscription_history','ai_requests','ai_credits','daily_usage','paypal_orders'] loop
    if to_regclass('public.' || t) is not null then
      for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop execute format('drop policy %I on public.%I', p.policyname, t); end loop;
      execute format('revoke all on public.%I from anon, authenticated', t);
      execute format('grant select on public.%I to authenticated', t);
      execute format('create policy owner_read on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t);
    end if;
  end loop;
end $$;

-- Old OAuth bearer/refresh secrets are preserved for operator revocation only.
do $$ declare t text; begin
  foreach t in array array['google_calendar_tokens','google_tasks_tokens','google_calendar_tokens_safe','google_tasks_tokens_safe','google_calendar_oauth_states','google_tasks_oauth_states','oauth_tokens','oauth_authorizations','oauth_apps','oauth_user_consents','api_request_logs'] loop
    if to_regclass('public.' || t) is not null then execute format('revoke all on public.%I from public, anon, authenticated', t); end if;
  end loop;
end $$;

-- Known private app tables: both old-row and new-row ownership are checked.
do $$ declare t text; k text; p record; begin
  foreach t in array array['tasks','habits','goals','journal_entries','focus_sessions','background_focus_sessions','daily_reflections','subjects','lessons','study_sessions','habit_completions','subtasks','subobjectives','ai_pending_actions','user_profiles','user_settings','profiles'] loop
    if to_regclass('public.' || t) is not null then
      k := case when t in ('profiles','user_profiles','user_settings') then 'id' else 'user_id' end;
      if t = 'profiles' and exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = t and column_name = 'user_id'
      ) then k := 'user_id'; end if;
      for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop execute format('drop policy %I on public.%I', p.policyname, t); end loop;
      execute format('revoke all on public.%I from anon', t);
      execute format('grant select, insert, update, delete on public.%I to authenticated', t);
      execute format('create policy owner_access on public.%I for all to authenticated using ((select auth.uid()) = %I) with check ((select auth.uid()) = %I)', t, k, k);
    end if;
  end loop;
end $$;

-- A linked record must belong to the same owner. A trigger prevents relationship
-- reassignment even when a client bypasses the application API.
create or replace function private.enforce_owned_references() returns trigger language plpgsql security invoker set search_path = '' as $$
declare v_row jsonb := to_jsonb(new); v_key text; v_table text; v_owner uuid; v_ref uuid;
begin
  for v_key, v_table in select * from (values ('linked_goal_id','goals'),('parent_goal_id','goals'),('parent_task_id','tasks'),('habit_id','habits'),('subject_id','subjects'),('lesson_id','lessons')) as refs(k,t) loop
    if v_row ? v_key and v_row->>v_key is not null then
      v_ref := (v_row->>v_key)::uuid;
      execute format('select user_id from public.%I where id = $1', v_table) into v_owner using v_ref;
      if v_owner is null or v_owner is distinct from new.user_id then raise exception 'Related record ownership mismatch' using errcode = '42501'; end if;
    end if;
  end loop;
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['tasks','habits','subtasks','subobjectives','habit_completions','lessons','study_sessions'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists enforce_owned_references on public.%I', t);
      execute format('create trigger enforce_owned_references before insert or update on public.%I for each row execute function private.enforce_owned_references()', t);
    end if;
  end loop;
end $$;

-- Generated types contain unrelated automation-engine secrets in public. Keep
-- server access, but remove these tables from both web roles. No rows are deleted.
do $$ declare t text; begin
  foreach t in array array['annotation_tag_entity','auth_identity','auth_provider_sync_history','credentials_entity','event_destinations','execution_annotation_tags','execution_annotations','execution_data','execution_entity','execution_metadata','folder','folder_tag','installed_nodes','installed_packages','invalid_auth_token','migrations','project','project_relation','role','settings','shared_credentials','shared_workflow','tag_entity','test_case_execution','test_definition','test_metric','test_run','user','user_api_keys','variables','webhook_entity','workflow_entity','workflow_history','workflow_statistics','workflows_tags'] loop
    if to_regclass('public.' || t) is not null then execute format('revoke all on public.%I from public, anon, authenticated', t); end if;
  end loop;
end $$;

create or replace function public.setup_new_subscriber() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.email is not null then insert into public.subscribers (user_id, email, subscribed, subscription_tier) values (new.id, new.email, false, null) on conflict (user_id) do nothing; end if;
  return new;
end $$;
revoke all on function public.setup_new_subscriber() from public, anon, authenticated;
do $$ begin
  if to_regprocedure('public.handle_new_user()') is not null then alter function public.handle_new_user() set search_path = ''; end if;
end $$;

-- AI credits and Stripe activation are installed by activate_ai_credits_and_billing.

-- Replace unsafe SECURITY DEFINER dynamic synchronization with a caller-scoped,
-- allowlisted implementation. Identifiers are quoted; values stay parameters.
create or replace function public.sync_offline_item(p_table_name text, p_user_id uuid, p_offline_id text, p_item jsonb) returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_id uuid; v_fields text; v_values text; v_updates text; v_allowed text[]; v_key text; v_item jsonb;
begin
  if auth.uid() is null or p_user_id is distinct from auth.uid() then raise exception 'Identity mismatch' using errcode = '42501'; end if;
  if p_table_name not in ('tasks','habits','goals','journal_entries','focus_sessions') then raise exception 'Invalid sync table' using errcode = '22023'; end if;
  if p_offline_id is null or length(p_offline_id) not between 1 and 200 or jsonb_typeof(p_item) is distinct from 'object' then raise exception 'Invalid sync record' using errcode = '22023'; end if;
  if p_item ? 'user_id' and p_item->>'user_id' is distinct from p_user_id::text then raise exception 'Ownership mismatch' using errcode = '42501'; end if;
  v_allowed := case p_table_name
    when 'tasks' then array['title','description','completed','due_date','priority','sort_order','linked_goal_id','parent_task_id']
    when 'habits' then array['title','description','frequency','target','category','streak','last_completed_at','sort_order','is_archived','linked_goal_id']
    when 'goals' then array['title','description','category','completed','progress','target_date','sort_order','is_archived']
    when 'journal_entries' then array['title','content','mood','tags']
    when 'focus_sessions' then array['title','duration','started_at','completed_at'] end;
  v_item := p_item - array['id','user_id','offline_id','created_at','updated_at','synced_at'];
  for v_key in select jsonb_object_keys(v_item) loop
    if not v_key = any(v_allowed) then raise exception 'Invalid sync field' using errcode = '22023'; end if;
  end loop;
  select string_agg(format('%I', a.attname),','), string_agg(format('r.%I', a.attname),','), string_agg(format('%1$I = r.%1$I', a.attname),',')
    into v_fields,v_values,v_updates from pg_attribute a where a.attrelid = to_regclass('public.' || p_table_name) and a.attnum > 0 and not a.attisdropped and v_item ? a.attname;
  if v_fields is null then raise exception 'Sync record has no editable fields' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':' || p_table_name || ':' || p_offline_id, 8308));
  execute format('select id from public.%I where user_id = $1 and offline_id = $2 for update', p_table_name) into v_id using p_user_id,p_offline_id;
  if v_id is not null then
    execute format('update public.%1$I t set %2$s, updated_at = now(), synced_at = now() from jsonb_populate_record(null::public.%1$I,$1) r where t.id = $2 and t.user_id = $3 returning t.id', p_table_name,v_updates) into v_id using v_item,v_id,p_user_id;
  else
    execute format('insert into public.%1$I(user_id,offline_id,synced_at,%2$s) select $1,$2,now(),%3$s from jsonb_populate_record(null::public.%1$I,$3) r returning id', p_table_name,v_fields,v_values) into v_id using p_user_id,p_offline_id,v_item;
  end if;
  return v_id;
end $$;
revoke all on function public.sync_offline_item(text,uuid,text,jsonb) from public, anon;
grant execute on function public.sync_offline_item(text,uuid,text,jsonb) to authenticated;

create or replace function public.batch_sync_offline_data(p_user_id uuid,p_tasks jsonb default null,p_habits jsonb default null,p_goals jsonb default null,p_journal jsonb default null,p_focus jsonb default null) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare v_group record; v_item jsonb; v_id uuid; v_ids jsonb; v_result jsonb := '{}'::jsonb; v_count integer := 0;
begin
  if auth.uid() is null or p_user_id is distinct from auth.uid() then raise exception 'Identity mismatch' using errcode = '42501'; end if;
  for v_group in select * from (values ('tasks','tasks',p_tasks),('habits','habits',p_habits),('goals','goals',p_goals),('journal','journal_entries',p_journal),('focus','focus_sessions',p_focus)) as groups(label,tbl,items) loop
    v_ids := '[]'::jsonb;
    if v_group.items is not null then
      if jsonb_typeof(v_group.items) is distinct from 'array' then raise exception 'Invalid sync batch'; end if;
      if jsonb_array_length(v_group.items) > 100 then raise exception 'Sync batch too large'; end if;
      for v_item in select value from jsonb_array_elements(v_group.items) loop
        v_id := public.sync_offline_item(v_group.tbl,p_user_id,v_item->>'offline_id',v_item);
        v_ids := v_ids || to_jsonb(v_id); v_count := v_count + 1;
      end loop;
    end if;
    v_result := v_result || jsonb_build_object(v_group.label,v_ids);
  end loop;
  return jsonb_build_object('success',true,'count',v_count,'synced_ids',v_result);
end $$;
revoke all on function public.batch_sync_offline_data(uuid,jsonb,jsonb,jsonb,jsonb,jsonb) from public, anon;
grant execute on function public.batch_sync_offline_data(uuid,jsonb,jsonb,jsonb,jsonb,jsonb) to authenticated;

commit;
