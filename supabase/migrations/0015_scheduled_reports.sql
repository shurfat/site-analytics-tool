-- Scheduled reports: a schedule row per site, generated reports with an
-- unguessable revocable token, and a run history that records failures.

create table if not exists public.report_schedules (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites(id) on delete cascade,
  name text not null,
  period_days integer not null default 28,
  frequency text not null default 'weekly' check (frequency in ('weekly', 'monthly')),
  day_of_week integer,
  day_of_month integer,
  hour_utc integer not null default 4,
  active boolean not null default true,
  last_run_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  schedule_id uuid references public.report_schedules(id) on delete set null,
  site_id uuid not null references public.sites(id) on delete cascade,
  period_start date not null,
  period_end date not null,
  token text not null unique,
  html text not null,
  payload jsonb not null default '{}'::jsonb,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists reports_site_created_idx on public.reports (site_id, created_at desc);

create table if not exists public.report_runs (
  id uuid primary key default gen_random_uuid(),
  schedule_id uuid references public.report_schedules(id) on delete set null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null check (status in ('success', 'failed', 'skipped')),
  report_id uuid references public.reports(id) on delete set null,
  error text
);

create index if not exists report_runs_started_idx on public.report_runs (started_at desc);

alter table public.report_schedules enable row level security;
alter table public.reports enable row level security;
alter table public.report_runs enable row level security;

drop policy if exists "report_schedules admin select" on public.report_schedules;
create policy "report_schedules admin select" on public.report_schedules
  for select using (public.is_portfolio_admin());
drop policy if exists "report_schedules require aal2" on public.report_schedules;
create policy "report_schedules require aal2" on public.report_schedules
  for select using ((select (auth.jwt() ->> 'aal')) = 'aal2');

drop policy if exists "reports admin select" on public.reports;
create policy "reports admin select" on public.reports
  for select using (public.is_portfolio_admin());
drop policy if exists "reports require aal2" on public.reports;
create policy "reports require aal2" on public.reports
  for select using ((select (auth.jwt() ->> 'aal')) = 'aal2');

drop policy if exists "report_runs admin select" on public.report_runs;
create policy "report_runs admin select" on public.report_runs
  for select using (public.is_portfolio_admin());
drop policy if exists "report_runs require aal2" on public.report_runs;
create policy "report_runs require aal2" on public.report_runs
  for select using ((select (auth.jwt() ->> 'aal')) = 'aal2');

grant select, insert, update, delete on public.report_schedules to service_role;
grant select, insert, update, delete on public.reports to service_role;
grant select, insert, update, delete on public.report_runs to service_role;
grant select on public.report_schedules to authenticated;
grant select on public.reports to authenticated;
grant select on public.report_runs to authenticated;

-- The shareable link: one report by token, only while it is not revoked. No
-- table access is granted to anon, so the token is the only way in.
create or replace function public.get_report(p_token text)
returns table (html text, created_at timestamptz, site_name text)
language sql
security definer
set search_path = public
as $$
  select r.html, r.created_at, s.name
  from public.reports r
  join public.sites s on s.id = r.site_id
  where r.token = p_token
    and r.revoked_at is null;
$$;

grant execute on function public.get_report(text) to anon, authenticated;
