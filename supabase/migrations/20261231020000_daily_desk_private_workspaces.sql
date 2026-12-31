create table public.daily_desk_workspaces (
 user_id uuid primary key references auth.users(id) on delete cascade,
 revision bigint not null default 1,
 payload jsonb not null check(jsonb_typeof(payload)='object')
);
alter table public.daily_desk_workspaces enable row level security;
revoke all on public.daily_desk_workspaces from public, anon, authenticated;
grant select,insert,update on public.daily_desk_workspaces to authenticated;
create policy own_workspace on public.daily_desk_workspaces for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
