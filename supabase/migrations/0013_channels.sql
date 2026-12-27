-- Channels page: GA4 sessions split by default channel group, with the landing
-- pages behind each channel. Fed by the GA4 sync; read-only for admins.

create table if not exists public.channel_daily (
  site_id uuid not null references public.sites(id) on delete cascade,
  metric_date date not null,
  channel text not null,
  sessions bigint not null default 0,
  users bigint not null default 0,
  key_events bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (site_id, metric_date, channel)
);

create index if not exists channel_daily_site_date_idx
  on public.channel_daily (site_id, metric_date);

create table if not exists public.channel_landing_daily (
  site_id uuid not null references public.sites(id) on delete cascade,
  metric_date date not null,
  channel text not null,
  landing_page text not null,
  sessions bigint not null default 0,
  users bigint not null default 0,
  key_events bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (site_id, metric_date, channel, landing_page)
);

create index if not exists channel_landing_daily_site_date_idx
  on public.channel_landing_daily (site_id, metric_date);

alter table public.channel_daily enable row level security;
alter table public.channel_landing_daily enable row level security;

drop policy if exists "channel_daily admin select" on public.channel_daily;
create policy "channel_daily admin select" on public.channel_daily
  for select using (public.is_portfolio_admin());

drop policy if exists "channel_daily require aal2" on public.channel_daily;
create policy "channel_daily require aal2" on public.channel_daily
  for select using ((select (auth.jwt() ->> 'aal')) = 'aal2');

drop policy if exists "channel_landing_daily admin select" on public.channel_landing_daily;
create policy "channel_landing_daily admin select" on public.channel_landing_daily
  for select using (public.is_portfolio_admin());

drop policy if exists "channel_landing_daily require aal2" on public.channel_landing_daily;
create policy "channel_landing_daily require aal2" on public.channel_landing_daily
  for select using ((select (auth.jwt() ->> 'aal')) = 'aal2');

-- PostgREST needs the table grants before the sync (service role) can write and
-- the dashboard (authenticated, gated by the RLS policies above) can read.
grant select, insert, update, delete on public.channel_daily to service_role;
grant select, insert, update, delete on public.channel_landing_daily to service_role;
grant select on public.channel_daily to authenticated;
grant select on public.channel_landing_daily to authenticated;
