-- Editable reports: the report becomes a document (numbers + editorial parts)
-- so the owner can edit it and a regeneration can refresh numbers without
-- touching what he wrote.

alter table public.reports add column if not exists doc jsonb;
alter table public.reports add column if not exists edited_at timestamptz;

create table if not exists public.report_versions (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  doc jsonb not null,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists report_versions_report_idx
  on public.report_versions (report_id, created_at desc);

alter table public.report_versions enable row level security;

drop policy if exists "report_versions admin select" on public.report_versions;
create policy "report_versions admin select" on public.report_versions
  for select using (public.is_portfolio_admin());
drop policy if exists "report_versions require aal2" on public.report_versions;
create policy "report_versions require aal2" on public.report_versions
  for select using ((select (auth.jwt() ->> 'aal')) = 'aal2');

drop policy if exists "report_versions admin insert" on public.report_versions;
create policy "report_versions admin insert" on public.report_versions
  for insert with check (public.is_portfolio_admin());

-- The owner can edit a report's document; nobody else can.
drop policy if exists "reports admin update" on public.reports;
create policy "reports admin update" on public.reports
  for update using (public.is_portfolio_admin())
  with check (public.is_portfolio_admin());

grant select, insert, update, delete on public.report_versions to service_role;
grant select on public.report_versions to authenticated;
grant insert on public.report_versions to authenticated;
grant update on public.reports to authenticated;

-- The public link now hands back the document as well as the stored HTML.
drop function if exists public.get_report(text);
create or replace function public.get_report(p_token text)
returns table (html text, doc jsonb, created_at timestamptz, site_name text)
language sql
security definer
set search_path = public
as $$
  select r.html, r.doc, r.created_at, s.name
  from public.reports r
  join public.sites s on s.id = r.site_id
  where r.token = p_token
    and r.revoked_at is null;
$$;

grant execute on function public.get_report(text) to anon, authenticated;
