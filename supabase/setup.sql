-- Task Manager: database setup
-- Run this once in Supabase: SQL Editor -> New query -> paste everything -> Run.
-- It is safe to run on a fresh project only.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  mobile text not null unique,
  post text,
  team_id uuid references public.teams (id),
  role text not null default 'member' check (role in ('founder', 'lead', 'member')),
  approved boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  ref bigint generated always as identity,
  title text not null,
  instruction text,
  priority text not null default 'routine' check (priority in ('routine', 'urgent')),
  status text not null default 'unallocated' check (
    status in ('unallocated', 'allocated', 'started', 'blocked', 'returned', 'submitted', 'closed', 'cancelled')
  ),
  requester_id uuid not null references public.profiles (id),
  requester_team_id uuid references public.teams (id),
  team_id uuid not null references public.teams (id),
  accountable_id uuid not null references public.profiles (id),
  assignee_id uuid references public.profiles (id),
  next_owner_id uuid references public.profiles (id),
  due_at timestamptz not null,
  internal_due_at timestamptz,
  blocked_reason text,
  result_note text,
  parent_task_id uuid references public.tasks (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  submitted_at timestamptz,
  closed_at timestamptz
);

create index tasks_assignee_idx on public.tasks (assignee_id);
create index tasks_accountable_idx on public.tasks (accountable_id);
create index tasks_requester_idx on public.tasks (requester_id);
create index tasks_team_idx on public.tasks (team_id);

create table public.task_events (
  id bigint generated always as identity primary key,
  task_id uuid not null references public.tasks (id) on delete cascade,
  actor_id uuid references public.profiles (id),
  action text not null,
  note text,
  created_at timestamptz not null default now()
);

create index task_events_task_idx on public.task_events (task_id, created_at);

-- ---------------------------------------------------------------------------
-- Helper functions (who is asking, and what may they see)
-- ---------------------------------------------------------------------------

create function public.is_approved() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select approved from profiles where id = auth.uid()), false);
$$;

create function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and approved;
$$;

create function public.my_team() returns uuid
language sql stable security definer set search_path = public as $$
  select team_id from profiles where id = auth.uid() and approved;
$$;

create function public.can_see_task(
  p_requester uuid, p_assignee uuid, p_accountable uuid, p_team uuid, p_requester_team uuid
) returns boolean
language sql stable security definer set search_path = public as $$
  select is_approved() and (
    p_requester = auth.uid()
    or p_assignee = auth.uid()
    or p_accountable = auth.uid()
    or my_role() = 'founder'
    or (my_role() = 'lead' and (p_team = my_team() or p_requester_team = my_team()))
  );
$$;

-- ---------------------------------------------------------------------------
-- Access rules: people can only read. Every change goes through a function
-- below, and each function checks that the caller has the authority.
-- ---------------------------------------------------------------------------

alter table public.teams enable row level security;
alter table public.profiles enable row level security;
alter table public.tasks enable row level security;
alter table public.task_events enable row level security;

create policy teams_read on public.teams
  for select to authenticated using (true);

create policy profiles_read on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_approved());

create policy tasks_read on public.tasks
  for select to authenticated using (
    public.can_see_task(requester_id, assignee_id, accountable_id, team_id, requester_team_id)
  );

create policy task_events_read on public.task_events
  for select to authenticated using (
    exists (select 1 from public.tasks t where t.id = task_events.task_id)
  );

revoke insert, update, delete, truncate on public.teams, public.profiles, public.tasks, public.task_events
  from anon, authenticated;
revoke select on public.teams, public.profiles, public.tasks, public.task_events from anon;

-- ---------------------------------------------------------------------------
-- Joining and approval
-- ---------------------------------------------------------------------------

-- A person fills in their own profile. The very first person to register
-- becomes the founder and is approved automatically; everyone after waits.
create function public.register_profile(
  p_full_name text, p_mobile text, p_post text, p_team_id uuid
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_first boolean;
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  if exists (select 1 from profiles where id = auth.uid()) then
    raise exception 'You have already registered.';
  end if;
  if coalesce(trim(p_full_name), '') = '' then raise exception 'Please enter your name.'; end if;
  if p_mobile !~ '^[0-9]{10}$' then raise exception 'Enter a 10-digit mobile number.'; end if;
  if exists (select 1 from profiles where mobile = p_mobile) then
    raise exception 'This mobile number is already registered.';
  end if;

  select not exists (select 1 from profiles) into v_first;

  insert into profiles (id, full_name, mobile, post, team_id, role, approved)
  values (
    auth.uid(), trim(p_full_name), p_mobile, nullif(trim(p_post), ''), p_team_id,
    case when v_first then 'founder' else 'member' end, v_first
  );
end;
$$;

-- Founder approves a person, sets their role and team, or removes access.
create function public.set_profile_access(
  p_user uuid, p_approved boolean, p_role text, p_team_id uuid
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if my_role() is distinct from 'founder' then
    raise exception 'Only a founder can change access.';
  end if;
  if p_user = auth.uid() and (not p_approved or p_role <> 'founder') then
    raise exception 'You cannot remove your own founder access.';
  end if;
  if p_role not in ('founder', 'lead', 'member') then raise exception 'Unknown role.'; end if;

  update profiles set approved = p_approved, role = p_role, team_id = p_team_id where id = p_user;
  if not found then raise exception 'Person not found.'; end if;
end;
$$;

create function public.add_team(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if my_role() is distinct from 'founder' then
    raise exception 'Only a founder can add a team.';
  end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Enter a team name.'; end if;
  insert into teams (name) values (trim(p_name)) returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Task actions
-- ---------------------------------------------------------------------------

create function public.log_event(p_task uuid, p_action text, p_note text) returns void
language sql security definer set search_path = public as $$
  insert into task_events (task_id, actor_id, action, note)
  values (p_task, auth.uid(), p_action, nullif(trim(p_note), ''));
$$;

-- Anyone approved can raise a request to a team. The team's lead becomes
-- accountable; if the team has no lead yet, the founder is.
create function public.create_task(
  p_title text, p_instruction text, p_team_id uuid, p_due_at timestamptz, p_priority text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_accountable uuid;
  v_id uuid;
begin
  if not is_approved() then raise exception 'Your account is not approved yet.'; end if;
  if coalesce(trim(p_title), '') = '' then raise exception 'Please enter what is needed.'; end if;
  if p_due_at is null then raise exception 'Please set a deadline.'; end if;
  if p_priority not in ('routine', 'urgent') then raise exception 'Unknown priority.'; end if;
  if not exists (select 1 from teams where id = p_team_id) then raise exception 'Choose a team.'; end if;

  select id into v_accountable from profiles
   where team_id = p_team_id and role = 'lead' and approved
   order by created_at limit 1;
  if v_accountable is null then
    select id into v_accountable from profiles
     where role = 'founder' and approved order by created_at limit 1;
  end if;

  insert into tasks (title, instruction, priority, status, requester_id, requester_team_id,
                     team_id, accountable_id, next_owner_id, due_at)
  values (trim(p_title), nullif(trim(p_instruction), ''), p_priority, 'unallocated', auth.uid(), my_team(),
          p_team_id, v_accountable, v_accountable, p_due_at)
  returning id into v_id;

  perform log_event(v_id, 'created', null);
  return v_id;
end;
$$;

-- The accountable lead chooses who does the work and may set an earlier
-- internal deadline. Also used to reassign while the task is open.
create function public.allocate_task(
  p_task uuid, p_assignee uuid, p_internal_due_at timestamptz
) returns void
language plpgsql security definer set search_path = public as $$
declare
  t tasks;
  v_name text;
begin
  select * into t from tasks where id = p_task for update;
  if not found then raise exception 'Task not found.'; end if;
  if t.accountable_id <> auth.uid() or not is_approved() then
    raise exception 'Only the accountable lead can allocate this task.';
  end if;
  if t.status not in ('unallocated', 'returned', 'allocated', 'started', 'blocked') then
    raise exception 'This task can no longer be allocated.';
  end if;
  select full_name into v_name from profiles
   where id = p_assignee and approved and (team_id = t.team_id or id = t.accountable_id);
  if v_name is null then raise exception 'Choose an approved person from the receiving team.'; end if;
  if p_internal_due_at is not null and p_internal_due_at > t.due_at then
    raise exception 'The internal deadline cannot be later than the requester''s deadline.';
  end if;

  update tasks set assignee_id = p_assignee, next_owner_id = p_assignee, status = 'allocated',
         internal_due_at = p_internal_due_at, blocked_reason = null, updated_at = now()
   where id = p_task;

  perform log_event(p_task,
    case when t.assignee_id is null or t.assignee_id = p_assignee then 'allocated' else 'reassigned' end,
    'To ' || v_name);
end;
$$;

-- Internal helper: load a task and confirm the caller is the person doing it.
create function public.task_for_assignee(p_task uuid) returns public.tasks
language plpgsql security definer set search_path = public as $$
declare t tasks;
begin
  select * into t from tasks where id = p_task for update;
  if not found then raise exception 'Task not found.'; end if;
  if t.assignee_id is distinct from auth.uid() or not is_approved() then
    raise exception 'Only the person assigned can do this.';
  end if;
  return t;
end;
$$;

create function public.start_task(p_task uuid) returns void
language plpgsql security definer set search_path = public as $$
declare t tasks;
begin
  t := task_for_assignee(p_task);
  if t.status not in ('allocated', 'blocked') then raise exception 'This task cannot be started now.'; end if;
  update tasks set status = 'started', next_owner_id = t.assignee_id, blocked_reason = null, updated_at = now()
   where id = p_task;
  perform log_event(p_task, case when t.status = 'blocked' then 'resumed' else 'started' end, null);
end;
$$;

-- Blocked: the work stays with the assignee, but the lead must act next.
create function public.block_task(p_task uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare t tasks;
begin
  t := task_for_assignee(p_task);
  if t.status not in ('allocated', 'started') then raise exception 'This task cannot be marked blocked now.'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Say what is blocking the work.'; end if;
  update tasks set status = 'blocked', blocked_reason = trim(p_reason), next_owner_id = t.accountable_id,
         updated_at = now()
   where id = p_task;
  perform log_event(p_task, 'blocked', p_reason);
end;
$$;

-- The assignee cannot do the job and hands it back to the lead.
create function public.return_task(p_task uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare t tasks;
begin
  t := task_for_assignee(p_task);
  if t.status not in ('allocated', 'started', 'blocked') then raise exception 'This task cannot be returned now.'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Give a reason for returning the task.'; end if;
  update tasks set status = 'returned', next_owner_id = t.accountable_id, blocked_reason = null, updated_at = now()
   where id = p_task;
  perform log_event(p_task, 'returned', p_reason);
end;
$$;

-- Work done: the requester must now confirm.
create function public.submit_task(p_task uuid, p_result text) returns void
language plpgsql security definer set search_path = public as $$
declare t tasks;
begin
  t := task_for_assignee(p_task);
  if t.status not in ('allocated', 'started', 'blocked') then raise exception 'This task cannot be submitted now.'; end if;
  update tasks set status = 'submitted', result_note = nullif(trim(p_result), ''), next_owner_id = t.requester_id,
         blocked_reason = null, submitted_at = now(), updated_at = now()
   where id = p_task;
  perform log_event(p_task, 'submitted', p_result);
end;
$$;

-- Internal helper: load a task and confirm the caller raised it.
create function public.task_for_requester(p_task uuid) returns public.tasks
language plpgsql security definer set search_path = public as $$
declare t tasks;
begin
  select * into t from tasks where id = p_task for update;
  if not found then raise exception 'Task not found.'; end if;
  if t.requester_id <> auth.uid() or not is_approved() then
    raise exception 'Only the requester can do this.';
  end if;
  return t;
end;
$$;

create function public.close_task(p_task uuid) returns void
language plpgsql security definer set search_path = public as $$
declare t tasks;
begin
  t := task_for_requester(p_task);
  if t.status <> 'submitted' then raise exception 'Only submitted work can be confirmed.'; end if;
  update tasks set status = 'closed', next_owner_id = null, closed_at = now(), updated_at = now()
   where id = p_task;
  perform log_event(p_task, 'closed', null);
end;
$$;

-- Needs more work: the same task goes back to the accountable lead.
create function public.rework_task(p_task uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare t tasks;
begin
  t := task_for_requester(p_task);
  if t.status <> 'submitted' then raise exception 'Only submitted work can be sent back.'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Say what still needs to be done.'; end if;
  update tasks set status = 'returned', next_owner_id = t.accountable_id, submitted_at = null, updated_at = now()
   where id = p_task;
  perform log_event(p_task, 'rework', p_reason);
end;
$$;

create function public.cancel_task(p_task uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare t tasks;
begin
  t := task_for_requester(p_task);
  if t.status in ('closed', 'cancelled') then raise exception 'This task is already finished.'; end if;
  update tasks set status = 'cancelled', next_owner_id = null, closed_at = now(), updated_at = now()
   where id = p_task;
  perform log_event(p_task, 'cancelled', p_reason);
end;
$$;

-- Anyone who can see a task can add a note to its history.
create function public.add_note(p_task uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare t tasks;
begin
  select * into t from tasks where id = p_task;
  if not found or not can_see_task(t.requester_id, t.assignee_id, t.accountable_id, t.team_id, t.requester_team_id) then
    raise exception 'Task not found.';
  end if;
  if coalesce(trim(p_note), '') = '' then raise exception 'Write a note first.'; end if;
  perform log_event(p_task, 'note', p_note);
end;
$$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------

-- Start from nothing, then allow only the functions people should call.
-- (log_event and the task_for_* helpers stay internal.)
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  public.is_approved(), public.my_role(), public.my_team(),
  public.can_see_task(uuid, uuid, uuid, uuid, uuid),
  public.register_profile(text, text, text, uuid),
  public.set_profile_access(uuid, boolean, text, uuid),
  public.add_team(text),
  public.create_task(text, text, uuid, timestamptz, text),
  public.allocate_task(uuid, uuid, timestamptz),
  public.start_task(uuid), public.block_task(uuid, text), public.return_task(uuid, text),
  public.submit_task(uuid, text), public.close_task(uuid), public.rework_task(uuid, text),
  public.cancel_task(uuid, text), public.add_note(uuid, text)
to authenticated;

-- ---------------------------------------------------------------------------
-- Starting teams (rename or add more later from the People screen)
-- ---------------------------------------------------------------------------

insert into public.teams (name) values ('Content'), ('Review'), ('Client Delivery');
