-- Narrow mitigation for hosted installations still running the legacy backend.
-- Preserve existing synchronization fields, read policies, service grants and rows.
begin;

do $migration$
declare
  v_signature text;
  v_oid regprocedure;
  v_definition text;
  v_guard text;
begin
  foreach v_signature in array array[
    'public.sync_offline_item(text,uuid,text,jsonb)',
    'public.batch_sync_offline_data(uuid,jsonb,jsonb,jsonb,jsonb,jsonb)',
    'public.consume_ai_credit(integer)',
    'public.decrement_ai_credits(uuid,integer)'
  ] loop
    v_oid := to_regprocedure(v_signature);
    if v_oid is null then continue; end if;
    if (select lanname from pg_language where oid =
        (select prolang from pg_proc where oid = v_oid)) <> 'plpgsql' then
      raise exception 'Unexpected language for %', v_signature;
    end if;
    v_definition := pg_get_functiondef(v_oid);
    if position('-- deepflow_legacy_access_guard' in v_definition) > 0 then
      continue;
    end if;
    v_guard := E'BEGIN\n  -- deepflow_legacy_access_guard\n';
    if v_signature <> 'public.consume_ai_credit(integer)' then
      v_guard := v_guard || E'  IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN\n    RAISE EXCEPTION ''Identity mismatch'' USING ERRCODE = ''42501'';\n  END IF;\n';
    end if;
    if v_signature in ('public.consume_ai_credit(integer)', 'public.decrement_ai_credits(uuid,integer)') then
      v_guard := v_guard || E'  IF auth.uid() IS NULL THEN\n    RAISE EXCEPTION ''Authentication required'' USING ERRCODE = ''42501'';\n  END IF;\n  IF amount IS NULL OR amount <= 0 THEN\n    RAISE EXCEPTION ''Invalid credit amount'' USING ERRCODE = ''22023'';\n  END IF;\n';
    end if;
    if v_definition !~* '\mBEGIN\M' then
      raise exception 'Unexpected function body for %', v_signature;
    end if;
    -- Replace only the first BEGIN in the inspected PL/pgSQL definition.
    execute regexp_replace(v_definition, '\mBEGIN\M', v_guard, 'i');
  end loop;
end;
$migration$;

do $migration$
declare v_table text;
begin
  foreach v_table in array array['subscribers','ai_credits','daily_usage','ai_requests'] loop
    if to_regclass('public.' || v_table) is not null then
      execute format(
        'revoke insert, update, delete, truncate, references, trigger on public.%I from public, anon, authenticated',
        v_table
      );
    end if;
  end loop;
  if to_regprocedure('public.reset_my_daily_ai_usage()') is not null then
    revoke execute on function public.reset_my_daily_ai_usage() from public, anon, authenticated;
  end if;
end;
$migration$;

commit;
