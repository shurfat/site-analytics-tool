// GA4 channel split: sessions per default channel group, plus the landing pages
// behind each channel. Written by the GA4 sync, read by the Channels page.
//
// AI assistants are their own channel. GA4 already ships an "AI Assistant"
// default group; the source list below catches sessions Google files under
// Organic Search or Referral instead, so the split stays honest either way.

import { fetchWithRetry } from "./http.ts";
import type { Ga4Report } from "./normalize.ts";

export const AI_CHANNEL = "AI Assistant";

export const AI_SOURCES = [
  "chatgpt.com",
  "chat.openai.com",
  "chatgpt",
  "openai.com",
  "gemini.google.com",
  "perplexity.ai",
  "copilot.microsoft.com",
  "claude.ai",
] as const;

/** The groups the Channels page names explicitly, in display order. */
export const NAMED_CHANNELS = [
  "Direct",
  "Organic Search",
  AI_CHANNEL,
  "Referral",
  "Organic Social",
  "Unassigned",
  "Paid Search",
  "Paid Social",
] as const;

const NOT_SET = "(not set)";
const MAX_ROWS = 100_000;

export interface ChannelDailyRow {
  site_id: string;
  metric_date: string;
  channel: string;
  sessions: number;
  users: number;
  key_events: number;
  updated_at: string;
}

export interface ChannelLandingRow extends ChannelDailyRow {
  landing_page: string;
}

/** GA4 returns dates as YYYYMMDD. */
function isoDate(raw: string | undefined): string | null {
  if (!raw || raw.length !== 8) return null;
  return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
}

function toInt(raw: string | undefined): number {
  const n = Number(raw ?? 0);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

/** Which channel a session belongs to, with AI assistants pulled out first. */
export function channelFor(group: string, source: string): string {
  const src = (source ?? "").toLowerCase().trim();
  const bare = src.replace(/^www\./, "");
  for (const ai of AI_SOURCES) {
    if (bare === ai || bare.endsWith(`.${ai}`)) return AI_CHANNEL;
  }
  const g = (group ?? "").trim();
  return g === "" || g === NOT_SET ? "Unassigned" : g;
}

/** Fold the raw report into one row per day/channel and per day/channel/page. */
export function normalizeChannelReport(
  report: Ga4Report,
  siteId: string,
  updatedAt: string,
): { daily: ChannelDailyRow[]; landing: ChannelLandingRow[] } {
  const daily = new Map<string, ChannelDailyRow>();
  const landing = new Map<string, ChannelLandingRow>();

  for (const row of report.rows ?? []) {
    const [dateRaw, groupRaw, sourceRaw, pageRaw] = (row.dimensionValues ?? []).map(
      (d) => d.value ?? "",
    );
    const date = isoDate(dateRaw);
    if (!date) continue;
    const channel = channelFor(groupRaw, sourceRaw);
    const page = pageRaw || NOT_SET;
    const [sessions, users, keyEvents] = (row.metricValues ?? []).map((m) =>
      toInt(m.value),
    );

    const dKey = `${date}|${channel}`;
    const d = daily.get(dKey) ??
      {
        site_id: siteId,
        metric_date: date,
        channel,
        sessions: 0,
        users: 0,
        key_events: 0,
        updated_at: updatedAt,
      };
    d.sessions += sessions;
    d.users += users;
    d.key_events += keyEvents;
    daily.set(dKey, d);

    const lKey = `${date}|${channel}|${page}`;
    const l = landing.get(lKey) ??
      {
        site_id: siteId,
        metric_date: date,
        channel,
        landing_page: page,
        sessions: 0,
        users: 0,
        key_events: 0,
        updated_at: updatedAt,
      };
    l.sessions += sessions;
    l.users += users;
    l.key_events += keyEvents;
    landing.set(lKey, l);
  }

  return { daily: [...daily.values()], landing: [...landing.values()] };
}


/** The events the Channels page breaks out day by day. */
export const TRACKED_EVENTS = [
  "whatsapp_click",
  "call_click",
  "purchase",
  "form_submit",
  // Fetched so a site that records its forms under another name can be counted
  // as a form submission for that site only (see FORM_EVENT_ALIASES).
  "submitform",
  // Intent only: someone started filling a form. Never counted as a submission.
  "form_start",
] as const;

/**
 * Sites whose contact forms fire a differently named event, agreed site by
 * site. Anything not listed here is left alone: an alias is never applied
 * globally, and form_start is deliberately not treated as a submission.
 */
export const FORM_EVENT_ALIASES: Record<string, string> = {
  "scopeagency.sa": "submitform",
};

export interface ChannelEventRow {
  site_id: string;
  metric_date: string;
  channel: string;
  event_name: string;
  event_count: number;
  updated_at: string;
}

export function channelEventReportBody(startDate: string, endDate: string) {
  return {
    dateRanges: [{ startDate, endDate }],
    dimensions: [
      { name: "date" },
      { name: "sessionDefaultChannelGroup" },
      { name: "sessionSource" },
      { name: "eventName" },
    ],
    metrics: [{ name: "eventCount" }],
    dimensionFilter: {
      filter: {
        fieldName: "eventName",
        inListFilter: { values: [...TRACKED_EVENTS] },
      },
    },
    limit: MAX_ROWS,
    keepEmptyRows: false,
  };
}

export function normalizeChannelEvents(
  report: Ga4Report,
  siteId: string,
  updatedAt: string,
  formAlias?: string,
): ChannelEventRow[] {
  const rows = new Map<string, ChannelEventRow>();
  for (const row of report.rows ?? []) {
    const [dateRaw, groupRaw, sourceRaw, eventRaw] = (row.dimensionValues ?? []).map(
      (d) => d.value ?? "",
    );
    const date = isoDate(dateRaw);
    const rawEvent = (eventRaw ?? "").trim();
    const eventName =
      formAlias && rawEvent === formAlias ? "form_submit" : rawEvent;
    if (!date || !eventName) continue;
    const count = toInt(row.metricValues?.[0]?.value);
    if (count <= 0) continue;
    const channel = channelFor(groupRaw, sourceRaw);
    const key = `${date}|${channel}|${eventName}`;
    const existing = rows.get(key);
    if (existing) {
      existing.event_count += count;
    } else {
      rows.set(key, {
        site_id: siteId,
        metric_date: date,
        channel,
        event_name: eventName,
        event_count: count,
        updated_at: updatedAt,
      });
    }
  }
  return [...rows.values()];
}

export function channelReportBody(startDate: string, endDate: string) {
  return {
    dateRanges: [{ startDate, endDate }],
    dimensions: [
      { name: "date" },
      { name: "sessionDefaultChannelGroup" },
      { name: "sessionSource" },
      { name: "landingPage" },
    ],
    metrics: [
      { name: "sessions" },
      { name: "totalUsers" },
      { name: "keyEvents" },
    ],
    limit: MAX_ROWS,
    keepEmptyRows: false,
  };
}

export async function fetchChannelReport(
  token: string,
  propertyId: string,
  startDate: string,
  endDate: string,
): Promise<Ga4Report> {
  const url = `https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(
    propertyId,
  )}:runReport`;
  const res = await fetchWithRetry(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(channelReportBody(startDate, endDate)),
  });
  if (!res.ok) throw new Error(`GA4 channel report returned HTTP ${res.status}`);
  return (await res.json()) as Ga4Report;
}

/** Replace the rows for one range so re-runs never leave stale channels behind. */
export async function replaceChannelRows(
  // deno-lint-ignore no-explicit-any
  admin: any,
  siteId: string,
  startDate: string,
  endDate: string,
  rows: {
    daily: ChannelDailyRow[];
    landing: ChannelLandingRow[];
    events?: ChannelEventRow[];
  },
): Promise<{ written: number }> {
  for (const [table, batch] of [
    ["channel_daily", rows.daily],
    ["channel_landing_daily", rows.landing],
    ["channel_event_daily", rows.events ?? []],
  ] as const) {
    const { error: deleteError } = await admin
      .from(table)
      .delete()
      .eq("site_id", siteId)
      .gte("metric_date", startDate)
      .lte("metric_date", endDate);
    if (deleteError) throw deleteError;
    if (batch.length === 0) continue;
    const { error } = await admin.from(table).insert(batch);
    if (error) throw error;
  }
  return {
    written:
      rows.daily.length + rows.landing.length + (rows.events?.length ?? 0),
  };
}
