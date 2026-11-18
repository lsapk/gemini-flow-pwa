begin;

alter table public.tasks
  add column repeat_interval text check (repeat_interval in ('daily','weekly','monthly')),
  add column reminder_at timestamptz,
  add column repeat_anchor_day integer check (repeat_anchor_day between 1 and 31),
  add column repeated_from uuid references public.tasks(id) on delete set null,
  add constraint task_schedule_requires_due_date
    check (due_date is not null or (repeat_interval is null and reminder_at is null));

create unique index tasks_repeated_once on public.tasks(repeated_from)
  where repeated_from is not null;
create index tasks_active_reminders on public.tasks(user_id,reminder_at)
  where not completed and reminder_at is not null;

create function public.schedule_next_task_occurrence()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  prior_due timestamp := new.due_date at time zone 'Europe/Paris';
  first_of_month timestamp;
  next_due timestamp;
  anchor_day integer;
begin
  if new.completed is not true or old.completed is true or new.repeat_interval is null then
    return new;
  end if;

  anchor_day := coalesce(new.repeat_anchor_day, extract(day from prior_due)::integer);
  if new.repeat_interval = 'monthly' then
    first_of_month := date_trunc('month',prior_due) + interval '1 month';
    next_due := first_of_month
      + (least(anchor_day,extract(day from first_of_month + interval '1 month - 1 day')::integer) - 1) * interval '1 day'
      + (prior_due - date_trunc('day',prior_due));
  else
    next_due := prior_due + case new.repeat_interval when 'daily' then interval '1 day' else interval '1 week' end;
  end if;

  insert into public.tasks (
    user_id,title,description,priority,completed,due_date,linked_goal_id,subject_id,
    repeat_interval,reminder_at,repeat_anchor_day,repeated_from
  ) values (
    new.user_id,new.title,new.description,new.priority,false,
    next_due at time zone 'Europe/Paris',new.linked_goal_id,new.subject_id,new.repeat_interval,
    (next_due + ((new.reminder_at at time zone 'Europe/Paris') - prior_due)) at time zone 'Europe/Paris',
    anchor_day,new.id
  ) on conflict (repeated_from) where repeated_from is not null do nothing;
  return new;
end;
$$;

revoke all on function public.schedule_next_task_occurrence() from public, anon, authenticated;
create trigger schedule_next_task_occurrence
  after update of completed on public.tasks
  for each row execute function public.schedule_next_task_occurrence();

commit;
