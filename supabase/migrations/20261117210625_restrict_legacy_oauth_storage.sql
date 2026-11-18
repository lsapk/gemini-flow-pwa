-- OAuth bearer material and token hashes belong exclusively to server routes.
-- Existing provider grants and encrypted google_private connections are retained.
begin;
do $migration$
declare v_name text;
begin
  foreach v_name in array array[
    'google_calendar_tokens', 'google_tasks_tokens',
    'google_calendar_tokens_safe', 'google_tasks_tokens_safe',
    'google_calendar_oauth_states', 'google_tasks_oauth_states',
    'oauth_tokens', 'oauth_authorizations'
  ] loop
    if to_regclass('public.' || v_name) is not null then
      execute format('revoke all on public.%I from public, anon, authenticated', v_name);
    end if;
  end loop;
end;
$migration$;
commit;
