import { supabase } from "@/lib/supabase";

// Read-only queries for the Channels page. RLS (admin + aal2) applies as on
// every other table.
// biome-ignore lint: untyped tables added after the generated types
const db = supabase as any;

async function fetchAll<T>(
  table: string,
  build: (q: any) => any,
  select = "*",
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(db.from(table).select(select)).range(
      from,
      from + 999,
    );
    if (error) throw error;
    out.push(...(data as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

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

export const getChannelDaily = (since: string) =>
  fetchAll<ChannelDay>("channel_daily", (q) =>
    q.gte("metric_date", since).order("metric_date"),
  );

export const getChannelLanding = (since: string) =>
  fetchAll<ChannelLandingDay>("channel_landing_daily", (q) =>
    q.gte("metric_date", since).order("metric_date"),
  );

export interface ChannelEventDay {
  site_id: string;
  metric_date: string;
  channel: string;
  event_name: string;
  event_count: number;
}

export const getChannelEvents = (since: string) =>
  fetchAll<ChannelEventDay>("channel_event_daily", (q) =>
    q.gte("metric_date", since).order("metric_date"),
  );
