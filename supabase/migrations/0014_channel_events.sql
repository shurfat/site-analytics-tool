-- Per-event counts by channel and day (whatsapp_click, call_click, purchase,
-- form_submit). Only events Google actually recorded get rows, so a missing
-- event reads as a tracking gap rather than a zero.

create table if not exists public.channel_event_daily (
  site_id uuid not null references public.sites(id) on delete cascade,
  metric_date date not null,
  channel text not null,
  event_name text not null,
  event_count bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (site_id, metric_date, channel, event_name)
);

create index if not exists channel_event_daily_site_date_idx
  on public.channel_event_daily (site_id, metric_date);

alter table public.channel_event_daily enable row level security;

drop policy if exists "channel_event_daily admin select" on public.channel_event_daily;
create policy "channel_event_daily admin select" on public.channel_event_daily
  for select using (public.is_portfolio_admin());

drop policy if exists "channel_event_daily require aal2" on public.channel_event_daily;
create policy "channel_event_daily require aal2" on public.channel_event_daily
  for select using ((select (auth.jwt() ->> 'aal')) = 'aal2');

grant select, insert, update, delete on public.channel_event_daily to service_role;
grant select on public.channel_event_daily to authenticated;
