import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CartesianGrid,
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
  getLeadUsers,
  getOrganicDaily,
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
const fmtMoney = (v: number) => (v ? Math.round(v).toLocaleString("en-US") : "0");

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

const blank = () => ({ sessions: 0, engaged: 0, tx: 0, rev: 0 });

export function OrganicPage() {
  const [days, setDays] = useState<number>(30);
  const [siteId, setSiteId] = useState<string>("all");
  const sites = useSites();
  const today = new Date();
  const since = iso(shift(today, days * 2));
  const daily = useQuery({ queryKey: ["organic-daily", since], queryFn: () => getOrganicDaily(since) });
  const landing = useQuery({ queryKey: ["organic-landing", since], queryFn: () => getOrganicLanding(since) });
  const cfg = useQuery({ queryKey: ["conv-config"], queryFn: getConversionConfig });
  const leads = useQuery({ queryKey: ["lead-users"], queryFn: getLeadUsers });

  const curStart = iso(shift(today, days - 1));
  const prevStart = iso(shift(today, days * 2 - 1));

  const model = useMemo(() => {
    if (!daily.data || !cfg.data || !sites.data || !leads.data) return null;
    const names = new Map(sites.data.map((s) => [s.id, s.name]));
    const stores = new Set(cfg.data.filter((c) => c.kind === "sale").map((c) => c.site_id));
    const per = new Map<string, { cur: ReturnType<typeof blank>; prev: ReturnType<typeof blank> }>();
    const get = (id: string) => {
      if (!per.has(id)) per.set(id, { cur: blank(), prev: blank() });
      return per.get(id)!;
    };
    const series = new Map<string, { date: string; sessions: number }>();
    for (const r of daily.data) {
      const inCur = r.metric_date >= curStart;
      const inPrev = !inCur && r.metric_date >= prevStart;
      if (!inCur && !inPrev) continue;
      const b = inCur ? get(r.site_id).cur : get(r.site_id).prev;
      b.sessions += Number(r.sessions);
      b.engaged += Number(r.engaged_sessions);
      b.tx += Number(r.transactions);
      b.rev += Number(r.revenue);
    }
    const lu = new Map<string, { cur?: (typeof leads.data)[number]; prev?: (typeof leads.data)[number] }>();
    for (const l of leads.data) {
      if (l.range_days !== days) continue;
      const o = lu.get(l.site_id) ?? {};
      o[l.period] = l;
      lu.set(l.site_id, o);
    }
    const rows = sites.data.map((s) => ({ id: s.id, name: s.name, isStore: stores.has(s.id), ...get(s.id), lead: lu.get(s.id) }));
    const sel = rows.filter((r) => siteId === "all" || r.id === siteId);
    const selIds = new Set(sel.map((r) => r.id));
    for (const r of daily.data) {
      if (!selIds.has(r.site_id) || r.metric_date < curStart) continue;
      const o = series.get(r.metric_date) ?? { date: r.metric_date, sessions: 0 };
      o.sessions += Number(r.sessions);
      series.set(r.metric_date, o);
    }
    const T = { ou: 0, ouP: 0, lu: 0, luP: 0, wa: 0, form: 0, call: 0 };
    for (const r of sel) {
      T.ou += r.lead?.cur?.organic_users ?? 0; T.ouP += r.lead?.prev?.organic_users ?? 0;
      T.lu += r.lead?.cur?.lead_users ?? 0; T.luP += r.lead?.prev?.lead_users ?? 0;
      T.wa += r.lead?.cur?.whatsapp_users ?? 0; T.form += r.lead?.cur?.form_users ?? 0; T.call += r.lead?.cur?.call_users ?? 0;
    }
    const lp = new Map<string, { page: string; site: string; sessions: number; engaged: number; tx: number; rev: number }>();
    for (const l of landing.data ?? []) {
      if (!selIds.has(l.site_id) || l.metric_date < curStart) continue;
      const k = l.site_id + "|" + l.landing_page;
      const o = lp.get(k) ?? { page: l.landing_page, site: names.get(l.site_id) ?? "", sessions: 0, engaged: 0, tx: 0, rev: 0 };
      o.sessions += Number(l.sessions); o.engaged += Number(l.engaged_sessions); o.tx += Number(l.transactions); o.rev += Number(l.revenue);
      lp.set(k, o);
    }
    return {
      sel,
      T,
      storeRows: sel.filter((r) => r.isStore),
      series: [...series.values()].sort((a, b) => a.date.localeCompare(b.date)),
      pages: [...lp.values()].sort((a, b) => b.sessions - a.sessions).slice(0, 25),
    };
  }, [daily.data, landing.data, cfg.data, sites.data, leads.data, siteId, days, curStart, prevStart]);

  const err = daily.isError || cfg.isError || landing.isError || leads.isError;
  const callNone = model ? model.T.call === 0 : false;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Organic Traffic &amp; Conversions</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            GA4, Organic Search only. Leads = people who contacted (WhatsApp, form or call). Store sales are shown separately.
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

      {err && <ErrorState description="Could not load organic data." onRetry={() => { void daily.refetch(); void leads.refetch(); }} />}
      {!model && !err && <Skeleton className="h-64 w-full" />}

      {model && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard label="Organic users" value={formatNumber(model.T.ou)} hint={<>vs previous <Delta cur={model.T.ou} prev={model.T.ouP} /></>} />
            <StatCard label="Users who contacted (any way)" value={formatNumber(model.T.lu)} hint={<>vs previous <Delta cur={model.T.lu} prev={model.T.luP} /></>} />
            <StatCard label="Lead rate (users)" value={fmtPct(pct(model.T.lu, model.T.ou))} hint="contacted users / organic users" />
            <StatCard label="WhatsApp users" value={formatNumber(model.T.wa)} />
            <StatCard label="Form / Call users" value={`${formatNumber(model.T.form)} / ${callNone ? "not tracked" : formatNumber(model.T.call)}`} hint="phone-link clicks are not captured by GA4 here" />
          </div>

          <Card>
            <CardHeader><CardTitle>Daily organic sessions</CardTitle></CardHeader>
            <CardContent>
              <div className="h-56 w-full">
                <ResponsiveContainer>
                  <LineChart data={model.series}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(v: string) => v.slice(5)} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="sessions" name="Sessions" stroke="hsl(199 89% 48%)" dot={false} strokeWidth={2} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Leads by site (last {days} days vs previous {days})</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-3">Site</th>
                    <th className="px-2 text-right">Organic users</th>
                    <th className="px-2 text-right">Contacted users</th>
                    <th className="px-2 text-right">Lead rate</th>
                    <th className="px-2 text-right">Prev. rate</th>
                    <th className="px-2 text-right">WhatsApp</th>
                    <th className="px-2 text-right">Form</th>
                    <th className="px-2 text-right">Call</th>
                  </tr>
                </thead>
                <tbody>
                  {[...model.sel].sort((a, b) => (b.lead?.cur?.organic_users ?? 0) - (a.lead?.cur?.organic_users ?? 0)).map((r) => {
                    const c = r.lead?.cur, p = r.lead?.prev;
                    return (
                      <tr key={r.id} className="border-b border-border/60">
                        <td className="py-2 pr-3 font-medium">{r.name}</td>
                        <td className="px-2 text-right tabular-nums">{formatNumber(c?.organic_users ?? 0)}</td>
                        <td className="px-2 text-right tabular-nums">{formatNumber(c?.lead_users ?? 0)}</td>
                        <td className="px-2 text-right tabular-nums font-medium">{fmtPct(pct(c?.lead_users ?? 0, c?.organic_users ?? 0))}</td>
                        <td className="px-2 text-right tabular-nums text-muted-foreground">{fmtPct(pct(p?.lead_users ?? 0, p?.organic_users ?? 0))}</td>
                        <td className="px-2 text-right tabular-nums">{formatNumber(c?.whatsapp_users ?? 0)}</td>
                        <td className="px-2 text-right tabular-nums">{formatNumber(c?.form_users ?? 0)}</td>
                        <td className="px-2 text-right tabular-nums text-muted-foreground">{c?.call_users ? formatNumber(c.call_users) : "not tracked"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-3 text-xs text-muted-foreground">
                Each person is counted once, however many times they clicked. WhatsApp = clicks on wa.me, wa.link or WhatsApp links (plus the Afaq chat button). Form = form_submit or submitform. Call needs a tel: link tracked in GA4, which no site has now.
                A person can use more than one way, so WhatsApp + Form can exceed Contacted users.
              </p>
            </CardContent>
          </Card>

          {model.storeRows.length > 0 && (
            <Card>
              <CardHeader><CardTitle>Store sales from organic (GA4 purchases)</CardTitle></CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full min-w-[620px] text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-3">Store</th>
                      <th className="px-2 text-right">Organic sessions</th>
                      <th className="px-2 text-right">Orders</th>
                      <th className="px-2 text-right">vs prev</th>
                      <th className="px-2 text-right">Revenue</th>
                      <th className="px-2 text-right">vs prev</th>
                      <th className="px-2 text-right">Orders per 100 sessions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {model.storeRows.map((r) => (
                      <tr key={r.id} className="border-b border-border/60">
                        <td className="py-2 pr-3 font-medium">{r.name}</td>
                        <td className="px-2 text-right tabular-nums">{formatNumber(r.cur.sessions)}</td>
                        <td className="px-2 text-right tabular-nums">{formatNumber(r.cur.tx)}</td>
                        <td className="px-2 text-right tabular-nums"><Delta cur={r.cur.tx} prev={r.prev.tx} /></td>
                        <td className="px-2 text-right tabular-nums">{fmtMoney(r.cur.rev)}</td>
                        <td className="px-2 text-right tabular-nums"><Delta cur={r.cur.rev} prev={r.prev.rev} /></td>
                        <td className="px-2 text-right tabular-nums">{r.cur.sessions ? ((r.cur.tx / r.cur.sessions) * 100).toFixed(2) : "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-3 text-xs text-muted-foreground">
                  Orders and revenue are what GA4 recorded (last-click Organic Search, store currency). They can differ from the store dashboard, for example orders paid on WhatsApp or tracking gaps.
                </p>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader><CardTitle>Top organic landing pages</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-3">Landing page</th>
                    {siteId === "all" && <th className="px-2">Site</th>}
                    <th className="px-2 text-right">Sessions</th>
                    <th className="px-2 text-right">Engagement</th>
                    <th className="px-2 text-right">Orders</th>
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
                      <td className="px-2 text-right tabular-nums">{formatNumber(p.tx)}</td>
                      <td className="px-2 text-right tabular-nums">{p.rev ? fmtMoney(p.rev) : "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
