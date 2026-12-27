import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSites } from "@/lib/hooks";
import {
  getChannelDaily,
  getChannelLanding,
  type ChannelDay,
  type ChannelLandingDay,
} from "@/lib/channels-api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import { formatNumber } from "@/lib/format";

const NAMED = [
  "Direct",
  "Organic Search",
  "AI Assistant",
  "Referral",
  "Organic Social",
  "Unassigned",
  "Paid Search",
  "Paid Social",
];

const iso = (d: Date) => d.toISOString().slice(0, 10);
const PERIODS = [
  { days: 28, label: "Last 28 days" },
  { days: 90, label: "Last 90 days" },
];

interface Totals {
  channel: string;
  sessions: number;
  users: number;
  key_events: number;
}

function orderChannels(names: string[]): string[] {
  const known = NAMED.filter((n) => names.includes(n));
  const rest = names.filter((n) => !NAMED.includes(n)).sort();
  return [...known, ...rest];
}

export function ChannelsPage() {
  const sites = useSites();
  const [siteId, setSiteId] = useState("");
  const [days, setDays] = useState(28);
  const [channel, setChannel] = useState<string | null>(null);
  const since = iso(new Date(Date.now() - (days - 1) * 864e5));

  const daily = useQuery({
    queryKey: ["channel-daily", since],
    queryFn: () => getChannelDaily(since),
  });
  const landing = useQuery({
    queryKey: ["channel-landing", since],
    queryFn: () => getChannelLanding(since),
  });

  const loaded = sites.data && daily.data && landing.data;
  const site = useMemo(
    () => sites.data?.find((s) => s.id === siteId) ?? sites.data?.[0],
    [sites.data, siteId],
  );

  const { rows, total } = useMemo(() => {
    if (!site || !daily.data) return { rows: [] as Totals[], total: 0 };
    const acc = new Map<string, Totals>();
    for (const r of daily.data as ChannelDay[]) {
      if (r.site_id !== site.id) continue;
      const o = acc.get(r.channel) ?? {
        channel: r.channel,
        sessions: 0,
        users: 0,
        key_events: 0,
      };
      o.sessions += Number(r.sessions);
      o.users += Number(r.users);
      o.key_events += Number(r.key_events);
      acc.set(r.channel, o);
    }
    const list = [...acc.values()];
    const sum = list.reduce((a, r) => a + r.sessions, 0);
    return {
      rows: orderChannels(list.map((r) => r.channel)).map(
        (c) => acc.get(c) as Totals,
      ),
      total: sum,
    };
  }, [site, daily.data]);

  const pages = useMemo(() => {
    if (!site || !channel || !landing.data) return [];
    const acc = new Map<
      string,
      { page: string; sessions: number; users: number; key_events: number }
    >();
    for (const r of landing.data as ChannelLandingDay[]) {
      if (r.site_id !== site.id || r.channel !== channel) continue;
      const o = acc.get(r.landing_page) ?? {
        page: r.landing_page,
        sessions: 0,
        users: 0,
        key_events: 0,
      };
      o.sessions += Number(r.sessions);
      o.users += Number(r.users);
      o.key_events += Number(r.key_events);
      acc.set(r.landing_page, o);
    }
    return [...acc.values()].sort((a, b) => b.sessions - a.sessions);
  }, [site, channel, landing.data]);

  const err = daily.isError || landing.isError || sites.isError;
  const selected = rows.find((r) => r.channel === channel) ?? null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Channels</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Where the site's sessions came from, and what each channel landed on.
          AI assistants are counted as their own channel, separate from organic
          search.
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <select
          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm sm:w-64"
          value={site?.id ?? ""}
          onChange={(e) => {
            setSiteId(e.target.value);
            setChannel(null);
          }}
        >
          {(sites.data ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <div className="inline-flex rounded-md border border-input p-0.5">
          {PERIODS.map((p) => (
            <button
              key={p.days}
              type="button"
              onClick={() => setDays(p.days)}
              className={`rounded px-3 py-1.5 text-sm ${
                days === p.days
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <span className="text-xs text-muted-foreground">from {since}</span>
      </div>

      {err && (
        <ErrorState
          description="Could not load channel data."
          onRetry={() => {
            void daily.refetch();
            void landing.refetch();
          }}
        />
      )}
      {!loaded && !err && <Skeleton className="h-64 w-full" />}

      {loaded && site && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Sessions by channel — {site.name}</CardTitle>
            </CardHeader>
            <CardContent>
              {rows.length === 0 ? (
                <p className="py-6 text-sm text-muted-foreground">
                  No sessions recorded for this site in the selected period yet.
                  Nothing is shown rather than zeros.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-xs text-muted-foreground">
                        <th className="py-2">Channel</th>
                        <th className="px-2 text-right">Sessions</th>
                        <th className="px-2 text-right">Share</th>
                        <th className="px-2 text-right">Users</th>
                        <th className="px-2 text-right">Key events</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => {
                        const share = total ? (r.sessions / total) * 100 : 0;
                        const active = r.channel === channel;
                        return (
                          <tr
                            key={r.channel}
                            onClick={() => setChannel(active ? null : r.channel)}
                            className={`cursor-pointer border-b border-border/60 hover:bg-muted/50 ${
                              active ? "bg-primary/10" : ""
                            }`}
                          >
                            <td className="py-2 font-medium">
                              <span className="mr-1 inline-block h-2 w-2 rounded-full bg-primary/60 align-middle" />
                              {r.channel}
                            </td>
                            <td className="px-2 text-right tabular-nums">
                              {formatNumber(r.sessions)}
                            </td>
                            <td className="px-2">
                              <div className="flex items-center justify-end gap-2">
                                <div className="h-1.5 w-24 overflow-hidden rounded bg-muted-foreground/20">
                                  <div
                                    className="h-full rounded bg-primary"
                                    style={{ width: `${Math.min(share, 100)}%` }}
                                  />
                                </div>
                                <span className="w-12 text-right tabular-nums">
                                  {share.toFixed(1)}%
                                </span>
                              </div>
                            </td>
                            <td className="px-2 text-right tabular-nums">
                              {formatNumber(r.users)}
                            </td>
                            <td className="px-2 text-right tabular-nums">
                              {formatNumber(r.key_events)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="text-sm font-medium">
                        <td className="py-2">Total</td>
                        <td className="px-2 text-right tabular-nums">
                          {formatNumber(total)}
                        </td>
                        <td className="px-2 text-right">100%</td>
                        <td />
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
              <p className="mt-3 text-xs text-muted-foreground">
                Source: GA4 session default channel group. AI Assistant covers
                sessions from chatgpt.com, chat.openai.com, gemini.google.com,
                perplexity.ai, copilot.microsoft.com and claude.ai, and is kept
                out of Organic Search.
              </p>
            </CardContent>
          </Card>

          {selected && (
            <Card>
              <CardHeader>
                <CardTitle>
                  {selected.channel} — landing pages ({formatNumber(pages.length)})
                </CardTitle>
              </CardHeader>
              <CardContent>
                {pages.length === 0 ? (
                  <p className="py-4 text-sm text-muted-foreground">
                    No landing pages recorded for this channel in the period.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[560px] text-sm">
                      <thead>
                        <tr className="border-b border-border text-left text-xs text-muted-foreground">
                          <th className="py-2">Landing page</th>
                          <th className="px-2 text-right">Sessions</th>
                          <th className="px-2 text-right">Users</th>
                          <th className="px-2 text-right">Key events</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pages.map((p) => (
                          <tr
                            key={p.page}
                            className="border-b border-border/60 align-top"
                          >
                            <td
                              className="max-w-[420px] break-all py-2 text-xs"
                              dir="ltr"
                            >
                              {p.page}
                            </td>
                            <td className="px-2 text-right tabular-nums">
                              {formatNumber(p.sessions)}
                            </td>
                            <td className="px-2 text-right tabular-nums">
                              {formatNumber(p.users)}
                            </td>
                            <td className="px-2 text-right tabular-nums">
                              {formatNumber(p.key_events)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
