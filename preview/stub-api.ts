// Preview stubs: real rows exported from channel_daily / channel_landing_daily.
import data from "./data.json";

export interface ChannelDay {
  site_id: string;
  metric_date: string;
  channel: string;
  sessions: number;
  users: number;
  key_events: number;
}

export interface ChannelLandingDay extends ChannelDay {
  landing_page: string;
}

const daily = data.daily as unknown as ChannelDay[];
const landing = data.landing as unknown as ChannelLandingDay[];

export async function getChannelDaily(since: string) {
  return daily.filter((r) => r.metric_date >= since);
}

export async function getChannelLanding(since: string) {
  return landing.filter((r) => r.metric_date >= since);
}

export interface ChannelEventDay {
  site_id: string;
  metric_date: string;
  channel: string;
  event_name: string;
  event_count: number;
}

const events = (data as unknown as { events: ChannelEventDay[] }).events ?? [];

export async function getChannelEvents(since: string) {
  return events.filter((r) => r.metric_date >= since);
}
