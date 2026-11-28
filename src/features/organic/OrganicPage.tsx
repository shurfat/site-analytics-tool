import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useSites } from "@/lib/hooks";
import {
  getConversionConfig,
  getOrganicDaily,
  getOrganicEvents,
  getOrganicLanding,
} from "@/lib/extra-api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { RangeSelector } from "@/components/ui/range-selector";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import { formatNumber } from "@/lib/format";

const RANGES = [7, 14, 30, 90, 180] as const;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const shift = (d: Date, n: number) => new Date(d.getTime() - n * 864e5);
const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : null);
const fmtPct = (v: number | null) => (v === null ? "-" : `${v.toFixed(1)}%`);
const fmtMoney = (v: number) => (v ? Math.round(v).toLocaleString("en-US") : "-");

function Delta({ cur, prev }: { cur: number; prev: number }) {
  if (!prev) return <span className="text-muted-foreground">-</span>;
  const c = ((cur - prev) / prev) * 100;
  const up = c >= 0;
  return (
    <span className={up ? "text-green-600" : "text-red-500"}>
      {up ? "+" : ""}
      {c.toFixed(0)}%
    </span>
  );
}

export function OrganicPage() {
  const [days, setDays] = useState<number>(30);
  const [siteId, setSiteId] = useState<string>("all");
  const sites = useSites();
  const today = new Date();
  const since = iso(shift(today, days * 2));
  const daily = useQuery({ queryKey: ["organic-daily", since], queryFn: () => getOrganicDaily(since) });
  const events = useQuery({ queryKey: ["organic-events", since], queryFn: () => getOrganicEvents(since) });
  const landing = useQuery({ queryKey: ["organic-landing", since], queryFn: () => getOrganicLanding(since) });
  const cfg = useQuery({ queryKey: ["conv-config"], queryFn: getConversionConfig });

  const curStart = iso(shift(today, days - 1));
  const prevStart = iso(shift(today, days * 2 - 1));

  const model = useMemo(() => {
    if (!daily.data || !events.data || !cfg.data || !sites.data) return null;
    const names = new Map(sites.data.map((s) => [s.id, s.name]));
    const convEvents = new Map<string, Set<string>>();
    const kinds = new Map<string, string>();
    for (const c of cfg.data) {
      if (!convEvents.has(c.site_id)) convEvents.set(c.site_id, new Set());
      convEvents.get(c.site_id)!.add(c.event_name);
      kinds.set(c.site_id, c.kind);
    }
    const blank = () => ({ sessions: 0, engaged: 0, users: 0, conv: 0, tx: 0, rev: 0, key: 0 });
    const per = new Map<string, { cur: ReturnType<typeof blank>; prev: ReturnType<typeof blank> }>();
    const get = (id: string) => {
      if (!per.has(id)) per.set(id, { cur: blank(), prev: blank() });
      return per.get(id)!;
    };
    const series = new Map<string, { date: string; sessions: number; conversions: number }>();
    for (const r of daily.data) {
      const inCur = r.metric_date >= curStart;
      const inPrev = !inCur && r.metric_date >= prevStart;
      if (!inCur && !inPrev) continue;
      const b = inCur ? get(r.site_id).cur : get(r.site_id).prev;
      b.sessions += Number(r.sessions);
      b.engaged += Number(r.engaged_sessions);
      b.users += Number(r.total_users);
      b.tx += Number(r.transactions);
      b.rev += Number(r.revenue);
      b.key += Number(r.key_events);
    }
    for (const e of events.data) {
      if (!convEvents.get(e.site_id)?.has(e.event_name)) continue;
      const inCur = e.metric_date >= curStart;
      const inPrev = !inCur && e.metric_date >= prevStart;
      if (!inCur && !inPrev) continue;
      (inCur ? get(e.site_id).cur : get(e.site_id).prev).conv += Number(e.event_count);
    }
    const rows = sites.data.map((s) => ({ id: s.id, name: s.name, domain: s.domain, kind: kinds.get(s.id) ?? null, ...get(s.id) }));
    const sel = rows.filter((r) => siteId === "all" || r.id === siteId);
    const selIds = new Set(sel.map((r) => r.id));
    for (const r of daily.data) {
      if (!selIds.has(r.site_id) || r.metric_date < curStart) continue;
      const o = series.get(r.metric_date) ?? { date: r.metric_date, sessions: 0, conversions: 0 };
      o.sessions += Number(r.sessions);
      series.set(r.metric_date, o);
    }
    for (const e of events.data) {
      if (!selIds.has(e.site_id) || e.metric_date < curStart || !convEvents.get(e.site_id)?.has(e.event_name)) continue;
      const o = series.get(e.metric_date) ?? { date: e.metric_date, sessions: 0, conversions: 0 };
      o.conversions += Number(e.event_count);
      series.set(e.metric_date, o);
    }
    const tot = blank(), totPrev = blank();
    for (const r of sel) for (const k of Object.keys(tot) as (keyof typeof tot)[]) { tot[k] += r.cur[k]; totPrev[k] += r.prev[k]; }
    const lp = new Map<string, { page: string; site: string; sessions: number; engaged: number; key: number; tx: number; rev: number }>();
    for (const l of landing.data ?? []) {
      if (!selIds.has(l.site_id) || l.metric_date < curStart) continue;
      const k = l.site_id + "|" + l.landing_page;
      const o = lp.get(k) ?? { page: l.landing_page, site: names.get(l.site_id) ?? "", sessions: 0, engaged: 0, key: 0, tx: 0, rev: 0 };
      o.sessions += Number(l.sessions); o.engaged += Number(l.engaged_sessions); o.key += Number(l.key_events); o.tx += Number(l.transactions); o.rev += Number(l.revenue);
      lp.set(k, o);
    }
    return {
      rows,
      tot,
      totPrev,
      series: [...series.values()].sort((a, b) => a.date.localeCompare(b.date)),
      pages: [...lp.values()].sort((a, b) => b.sessions - a.sessions).slice(0, 25),
    };
  }, [daily.data, events.data, landing.data, cfg.data, sites.data, siteId, curStart, prevStart]);

  const loading = !model && !daily.isError;
  const err = daily.isError || events.isError || cfg.isError || landing.isError;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Organic Traffic &amp; Conversions</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            GA4 sessions from Organic Search only: how many visits, and how many convert.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Site" className="h-8 rounded-md border border-border bg-card px-2 text-sm" value={siteId} onChange={(e) => setSiteId(e.target.value)}>
            <option value="all">All sites</option>
            {sites.data?.map((s) => (<option key={s.id} value={s.id}>{s.name}</option>))}
          </select>
          <RangeSelector days={days} onChange={setDays} ranges={RANGES} />
        </div>
      </div>

      {err && <ErrorState description="Could not load organic data." onRetry={() => { void daily.refetch(); void events.refetch(); }} />}
      {loading && <Skeleton className="h-64 w-full" />}

      {model && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard label="Organic sessions" value={formatNumber(model.tot.sessions)} hint={<>vs previous <Delta cur={model.tot.sessions} prev={model.totPrev.sessions} /></>} />
            <StatCard label="Engagement rate" value={fmtPct(pct(model.tot.engaged, model.tot.sessions))} hint={`${formatNumber(model.tot.engaged)} engaged sessions`} />
            <StatCard label="Conversions" value={formatNumber(model.tot.conv)} hint={<>vs previous <Delta cur={model.tot.conv} prev={model.totPrev.conv} /></>} />
            <StatCard label="Conversion rate" value={fmtPct(pct(model.tot.conv, model.tot.sessions))} hint="conversions / sessions" />
            <StatCard label="Purchases / revenue" value={`${formatNumber(model.tot.tx)} / ${fmtMoney(model.tot.rev)}`} hint="stores only" />
          </div>

          <Card>
            <CardHeader><CardTitle>Daily organic sessions and conversions</CardTitle></CardHeader>
            <CardContent>
              <div className="h-64 w-full">
                <ResponsiveContainer>
                  <LineChart data={model.series}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(v: string) => v.slice(5)} />
                    <YAxis yAxisId="l" tick={{ fontSize: 11 }} />
                    <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 11 }} allowDecimals={false} />
                    <Tooltip />
                    <Legend />
                    <Line yAxisId="l" type="monotone" dataKey="sessions" name="Sessions" stroke="hsl(199 89% 48%)" dot={false} strokeWidth={2} isAnimationActive={false} />
                    <Line yAxisId="r" type="monotone" dataKey="conversions" name="Conversions" stroke="hsl(142 71% 40%)" dot={false} strokeWidth={2} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>By site (last {days} days vs previous {days})</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-3">Site</th>
                    <th className="px-2 text-right">Organic sessions</th>
                    <th className="px-2 text-right">vs prev</th>
                    <th className="px-2 text-right">Engagement</th>
                    <th className="px-2 text-right">Conversions</th>
                    <th className="px-2 text-right">Conv. rate</th>
                    <th className="px-2 text-right">Purchases</th>
                    <th className="px-2 text-right">Revenue</th>
                    <th className="pl-2">Conversion = </th>
                  </tr>
                </thead>
                <tbody>
                  {model.rows.filter((r) => siteId === "all" || r.id === siteId).sort((a, b) => b.cur.sessions - a.cur.sessions).map((r) => (
                    <tr key={r.id} className="border-b border-border/60">
                      <td className="py-2 pr-3 font-medium">{r.name}</td>
                      <td className="px-2 text-right tabular-nums">{formatNumber(r.cur.sessions)}</td>
                      <td className="px-2 text-right tabular-nums"><Delta cur={r.cur.sessions} prev={r.prev.sessions} /></td>
                      <td className="px-2 text-right tabular-nums">{fmtPct(pct(r.cur.engaged, r.cur.sessions))}</td>
                      <td className="px-2 text-right tabular-nums">{r.kind ? formatNumber(r.cur.conv) : "-"}</td>
                      <td className="px-2 text-right tabular-nums">{r.kind ? fmtPct(pct(r.cur.conv, r.cur.sessions)) : "-"}</td>
                      <td className="px-2 text-right tabular-nums">{formatNumber(r.cur.tx)}</td>
                      <td className="px-2 text-right tabular-nums">{fmtMoney(r.cur.rev)}</td>
                      <td className="pl-2 text-xs text-muted-foreground">
                        {r.kind ? (cfg.data ?? []).filter((c) => c.site_id === r.id).map((c) => c.label ?? c.event_name).join(" + ") : <span className="text-amber-600">No conversion tracking in GA4</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Top organic landing pages</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-3">Landing page</th>
                    {siteId === "all" && <th className="px-2">Site</th>}
                    <th className="px-2 text-right">Sessions</th>
                    <th className="px-2 text-right">Engagement</th>
                    <th className="px-2 text-right">Key events</th>
                    <th className="px-2 text-right">Purchases</th>
                    <th className="px-2 text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {model.pages.map((p) => (
                    <tr key={p.site + p.page} className="border-b border-border/60">
                      <td className="max-w-[360px] truncate py-2 pr-3 text-left" dir="auto" title={p.page}>{p.page}</td>
                      {siteId === "all" && <td className="px-2 text-xs text-muted-foreground">{p.site}</td>}
                      <td className="px-2 text-right tabular-nums">{formatNumber(p.sessions)}</td>
                      <td className="px-2 text-right tabular-nums">{fmtPct(pct(p.engaged, p.sessions))}</td>
                      <td className="px-2 text-right tabular-nums">{formatNumber(p.key)}</td>
                      <td className="px-2 text-right tabular-nums">{formatNumber(p.tx)}</td>
                      <td className="px-2 text-right tabular-nums">{fmtMoney(p.rev)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-3 text-xs text-muted-foreground">
                Key events per landing page are the GA4 key events set on each property. The site table above uses the conversion events chosen per site.
              </p>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
