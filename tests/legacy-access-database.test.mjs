import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("legacy mitigation binds RPC identities and protects server-owned billing while preserving reads", async () => {
  const db = new PGlite();
  const alice = "11111111-1111-4111-8111-111111111111";
  const bob = "22222222-2222-4222-8222-222222222222";
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
      $$;
      grant usage on schema auth to public;
      create table public.ai_credits(user_id uuid primary key,credits integer,last_updated timestamptz);
      create table public.subscribers(user_id uuid primary key,subscribed boolean);
      create table public.daily_usage(user_id uuid primary key,ai_chat_count integer);
      create table public.ai_requests(user_id uuid);
      create table public.cap27_review_fixture(id integer);
      create table public.google_calendar_tokens(user_id uuid,access_token text,refresh_token text);
      create table public.google_tasks_tokens(user_id uuid,access_token text,refresh_token text);
      create view public.google_calendar_tokens_safe as select user_id from public.google_calendar_tokens;
      create table public.oauth_tokens(user_id uuid,access_token_hash text,scopes text[]);
      insert into public.google_calendar_tokens values ('${alice}','private-access','private-refresh');
      insert into public.ai_credits values ('${alice}',50,null),('${bob}',5,null);
      insert into public.subscribers values ('${alice}',false);
      insert into public.daily_usage values ('${alice}',4);
      grant all on all tables in schema public to public,anon,authenticated,service_role;
      alter table public.subscribers enable row level security;
      create policy legacy_owner_all on public.subscribers for all to authenticated
        using (user_id=auth.uid()) with check (user_id=auth.uid());
      create function public.sync_offline_item(p_table_name text,p_user_id uuid,p_offline_id text,p_item jsonb)
      returns uuid language plpgsql security definer as $$
      begin
        insert into public.ai_requests values (p_user_id);
        return p_user_id;
      end $$;
      create function public.batch_sync_offline_data(p_user_id uuid,p_tasks jsonb default null,
        p_habits jsonb default null,p_goals jsonb default null,p_journal jsonb default null,p_focus jsonb default null)
      returns jsonb language plpgsql security definer as $$
      begin
        perform public.sync_offline_item('tasks',p_user_id,'test','{}');
        return jsonb_build_object('success',true);
      end $$;
      create function public.consume_ai_credit(amount integer) returns integer
      language plpgsql security definer as $$
      declare remaining integer;
      begin
        update public.ai_credits set credits=credits-amount
          where user_id=auth.uid() and credits>=amount returning credits into remaining;
        return remaining;
      end $$;
      create function public.decrement_ai_credits(p_user_id uuid,amount integer) returns integer
      language plpgsql security definer as $$
      declare remaining integer;
      begin
        update public.ai_credits set credits=credits-amount
          where user_id=p_user_id and credits>=amount returning credits into remaining;
        return remaining;
      end $$;
      create function public.reset_my_daily_ai_usage() returns void
      language plpgsql security definer as $$
      begin delete from public.daily_usage where user_id=auth.uid(); end $$;
    `);
    const migration = await readFile(new URL(
      "../supabase/migrations/20261117205542_mitigate_legacy_rpc_and_billing_access.sql",
      import.meta.url,
    ), "utf8");
    await db.exec(migration);
    await db.exec(migration);
    const oauthMigration = await readFile(new URL(
      "../supabase/migrations/20261117210625_restrict_legacy_oauth_storage.sql",
      import.meta.url,
    ), "utf8");
    await db.exec(oauthMigration);
    await db.exec(oauthMigration);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [alice]);
    await db.exec("set role authenticated");
    for (const operation of [
      () => db.query("select public.sync_offline_item('tasks',$1,'test','{}')", [bob]),
      () => db.query("select public.batch_sync_offline_data($1)", [bob]),
      () => db.query("select public.decrement_ai_credits($1,1)", [bob]),
    ]) await assert.rejects(operation, /Identity mismatch/);
    for (const amount of [-100, 0, null]) {
      await assert.rejects(db.query("select public.consume_ai_credit($1)", [amount]), /Invalid credit amount/);
      await assert.rejects(db.query("select public.decrement_ai_credits($1,$2)", [alice, amount]), /Invalid credit amount/);
    }
    await assert.rejects(db.query("select public.reset_my_daily_ai_usage()"), /permission denied/);
    for (const table of ["subscribers", "ai_credits", "daily_usage", "ai_requests"]) {
      await assert.rejects(db.query(`delete from public.${table}`), /permission denied/);
      await assert.rejects(db.query(`insert into public.${table}(user_id) values ($1)`, [alice]), /permission denied/);
    }
    await assert.rejects(db.query("update public.subscribers set subscribed=true"), /permission denied/);
    await assert.rejects(db.query("update public.ai_credits set credits=10000"), /permission denied/);
    for (const table of ["google_calendar_tokens", "google_tasks_tokens", "google_calendar_tokens_safe", "oauth_tokens"]) {
      await assert.rejects(db.query(`select * from public.${table}`), /permission denied/);
    }
    assert.equal((await db.query("select * from public.subscribers")).rows.length, 1);
    assert.equal((await db.query("select public.consume_ai_credit(2) remaining")).rows[0].remaining, 48);
    assert.equal((await db.query("select public.batch_sync_offline_data($1) result", [alice])).rows[0].result.success, true);
    await db.exec("reset role; set role service_role");
    assert.equal((await db.query("select refresh_token from public.google_calendar_tokens")).rows[0].refresh_token, "private-refresh");
    await db.query("update public.ai_credits set credits=credits+1 where user_id=$1", [alice]);
    await db.exec("reset role");
    assert.equal((await db.query("select credits from public.ai_credits where user_id=$1", [bob])).rows[0].credits, 5);
    assert.equal((await db.query("select relrowsecurity from pg_class where oid='public.cap27_review_fixture'::regclass")).rows[0].relrowsecurity, false);
    await db.query("select set_config('request.jwt.claim.sub','',false)");
    await db.exec("set role anon");
    await assert.rejects(db.query("select public.batch_sync_offline_data($1)", [alice]), /Identity mismatch/);
    await assert.rejects(db.query("select public.consume_ai_credit(1)"), /Authentication required/);
  } finally {
    await db.close();
  }
});
