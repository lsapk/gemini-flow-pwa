-- Activate credits and verified Stripe subscriptions without rewriting shared-schema policies.
begin;
create schema if not exists deepflow_billing;
revoke all on schema deepflow_billing from public, anon, authenticated;
grant usage on schema deepflow_billing to service_role, authenticated;

alter table public.subscribers add column if not exists stripe_verified_at timestamptz;
alter table public.subscribers add column if not exists stripe_subscription_id text;
alter table public.subscribers add column if not exists stripe_event_created bigint not null default 0;
create unique index if not exists subscribers_user_id_unique on public.subscribers(user_id);
create unique index if not exists subscribers_stripe_customer_unique on public.subscribers(stripe_customer_id) where stripe_customer_id is not null;

create table if not exists public.ai_credit_plans (tier text primary key, daily_credits integer not null check (daily_credits between 0 and 10000));
insert into public.ai_credit_plans values ('free',5), ('basic',50), ('premium',200), ('ultimate',500) on conflict (tier) do nothing;
alter table public.ai_credit_plans enable row level security;
revoke all on public.ai_credit_plans from public, anon, authenticated;
grant all on public.ai_credit_plans to service_role;

create table if not exists public.ai_credit_usage (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  service text not null check (service in ('chat','analysis')), status text not null default 'reserved' check (status in ('reserved','succeeded','refunded')),
  created_at timestamptz not null default now(), completed_at timestamptz
);
create index if not exists ai_credit_usage_user_day on public.ai_credit_usage(user_id, created_at) where status <> 'refunded';
alter table public.ai_credit_usage enable row level security;
revoke all on public.ai_credit_usage from public, anon, authenticated;
grant select on public.ai_credit_usage to authenticated;
grant all on public.ai_credit_usage to service_role;
drop policy if exists owner_read on public.ai_credit_usage;
create policy owner_read on public.ai_credit_usage for select to authenticated using ((select auth.uid()) = user_id);

create table if not exists public.stripe_webhook_events (event_id text primary key, created_at timestamptz not null default now());
alter table public.stripe_webhook_events enable row level security;
revoke all on public.stripe_webhook_events from public, anon, authenticated;
grant all on public.stripe_webhook_events to service_role;

create or replace function deepflow_billing.ai_usage(p_user_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_tier text := 'free'; v_limit integer; v_used integer; v_start timestamptz := date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
begin
  select lower(subscription_tier) into v_tier from public.subscribers where user_id = p_user_id and subscribed and stripe_verified_at is not null and subscription_end > now();
  v_tier := coalesce(v_tier, 'free');
  select daily_credits into v_limit from public.ai_credit_plans where tier = v_tier;
  if v_limit is null then v_tier := 'free'; select daily_credits into v_limit from public.ai_credit_plans where tier = 'free'; end if;
  select count(*)::integer into v_used from public.ai_credit_usage where user_id = p_user_id and created_at >= v_start and status <> 'refunded';
  return jsonb_build_object('tier',v_tier,'is_premium',v_tier <> 'free','daily_limit',v_limit,'used',v_used,'remaining',greatest(v_limit-v_used,0),'resets_at',v_start + interval '1 day');
end $$;
revoke all on function deepflow_billing.ai_usage(uuid) from public, anon, authenticated;

create or replace function deepflow_billing.reserve_ai_credit(p_user_id uuid, p_service text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_usage jsonb; v_id uuid;
begin
  if p_user_id is null or p_service is null or p_service not in ('chat','analysis') then raise exception 'Invalid reservation' using errcode = '22023'; end if;
  -- One transaction-scoped lock per identity serializes simultaneous requests.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 8307));
  v_usage := deepflow_billing.ai_usage(p_user_id);
  if (v_usage->>'remaining')::integer <= 0 then return v_usage || jsonb_build_object('allowed',false); end if;
  insert into public.ai_credit_usage(user_id,service) values (p_user_id,p_service) returning id into v_id;
  return deepflow_billing.ai_usage(p_user_id) || jsonb_build_object('allowed',true,'reservation_id',v_id);
end $$;
revoke all on function deepflow_billing.reserve_ai_credit(uuid,text) from public, anon, authenticated;
grant execute on function deepflow_billing.reserve_ai_credit(uuid,text) to service_role;
create or replace function public.reserve_ai_credit(p_user_id uuid, p_service text) returns jsonb language sql security invoker set search_path = '' as $$ select deepflow_billing.reserve_ai_credit(p_user_id,p_service) $$;
revoke all on function public.reserve_ai_credit(uuid,text) from public, anon, authenticated;
grant execute on function public.reserve_ai_credit(uuid,text) to service_role;

create or replace function deepflow_billing.finish_ai_credit(p_reservation_id uuid, p_succeeded boolean) returns void language plpgsql security definer set search_path = '' as $$
declare v_usage public.ai_credit_usage;
begin
  if p_succeeded is null then raise exception 'Result required' using errcode = '22023'; end if;
  update public.ai_credit_usage set status = case when p_succeeded then 'succeeded' else 'refunded' end, completed_at = now() where id = p_reservation_id and status = 'reserved' returning * into v_usage;
  if found and p_succeeded then insert into public.ai_requests(user_id,service) values (v_usage.user_id,v_usage.service); end if;
end $$;
revoke all on function deepflow_billing.finish_ai_credit(uuid,boolean) from public, anon, authenticated;
grant execute on function deepflow_billing.finish_ai_credit(uuid,boolean) to service_role;
create or replace function public.finish_ai_credit(p_reservation_id uuid, p_succeeded boolean) returns void language sql security invoker set search_path = '' as $$ select deepflow_billing.finish_ai_credit(p_reservation_id,p_succeeded) $$;
revoke all on function public.finish_ai_credit(uuid,boolean) from public, anon, authenticated;
grant execute on function public.finish_ai_credit(uuid,boolean) to service_role;

create or replace function deepflow_billing.get_ai_usage() returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  return deepflow_billing.ai_usage(auth.uid());
end $$;
revoke all on function deepflow_billing.get_ai_usage() from public, anon;
grant execute on function deepflow_billing.get_ai_usage() to authenticated;
create or replace function public.get_ai_usage() returns jsonb language sql security invoker set search_path = '' as $$ select deepflow_billing.get_ai_usage() $$;
revoke all on function public.get_ai_usage() from public, anon;
grant execute on function public.get_ai_usage() to authenticated;

create or replace function deepflow_billing.apply_stripe_subscription(p_event_id text, p_event_created bigint, p_user_id uuid, p_customer_id text, p_subscription_id text, p_subscribed boolean, p_tier text, p_subscription_end timestamptz) returns void language plpgsql security definer set search_path = '' as $$
declare v_customer text; v_last bigint;
begin
  if p_event_id !~ '^evt_[A-Za-z0-9]+$' or p_event_created is null or p_subscribed is null or p_subscription_end is null or (p_subscribed and (p_tier is null or p_tier not in ('basic','premium','ultimate'))) then raise exception 'Invalid subscription event'; end if;
  select stripe_customer_id, stripe_event_created into v_customer, v_last from public.subscribers where user_id = p_user_id for update;
  if v_customer is null or v_customer is distinct from p_customer_id then raise exception 'Customer ownership mismatch' using errcode = '42501'; end if;
  insert into public.stripe_webhook_events(event_id) values (p_event_id) on conflict do nothing;
  if not found or p_event_created < v_last then return; end if;
  update public.subscribers set subscribed = p_subscribed, subscription_tier = p_tier, subscription_end = p_subscription_end, stripe_subscription_id = p_subscription_id, stripe_verified_at = now(), stripe_event_created = p_event_created, updated_at = now() where user_id = p_user_id;
end $$;
revoke all on function deepflow_billing.apply_stripe_subscription(text,bigint,uuid,text,text,boolean,text,timestamptz) from public, anon, authenticated;
grant execute on function deepflow_billing.apply_stripe_subscription(text,bigint,uuid,text,text,boolean,text,timestamptz) to service_role;
create or replace function public.apply_stripe_subscription(p_event_id text, p_event_created bigint, p_user_id uuid, p_customer_id text, p_subscription_id text, p_subscribed boolean, p_tier text, p_subscription_end timestamptz) returns void language sql security invoker set search_path = '' as $$ select deepflow_billing.apply_stripe_subscription(p_event_id,p_event_created,p_user_id,p_customer_id,p_subscription_id,p_subscribed,p_tier,p_subscription_end) $$;
revoke all on function public.apply_stripe_subscription(text,bigint,uuid,text,text,boolean,text,timestamptz) from public, anon, authenticated;
grant execute on function public.apply_stripe_subscription(text,bigint,uuid,text,text,boolean,text,timestamptz) to service_role;

commit;
