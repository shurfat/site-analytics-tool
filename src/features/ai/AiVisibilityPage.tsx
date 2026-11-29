import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useSites } from "@/lib/hooks";
import { getAiReadiness, getAiReferrals, getOrganicDaily } from "@/lib/extra-api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { RangeSelector } from "@/components/ui/range-selector";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import { formatNumber } from "@/lib/format";

const RANGES = [7, 14, 30, 90, 180] as const;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const shift = (d: Date, n: number) => new Date(d.getTime() - n * 864e5);
const BOTS: [string, string][] = [
  ["GPTBot", "ChatGPT training"],
  ["OAI-SearchBot", "ChatGPT search"],
  ["ChatGPT-User", "ChatGPT browsing"],
  ["ClaudeBot", "Claude"],
  ["PerplexityBot", "Perplexity"],
  ["Google-Extended", "Gemini training"],
];

function Delta({ cur, prev }: { cur: number; prev: number }) {
  if (!prev) return <span className="text-muted-foreground">{cur ? "new" : "-"}</span>;
  const c = ((cur - prev) / prev) * 100;
  return <span className={c >= 0 ? "text-green-600" : "text-red-500"}>{c >= 0 ? "+" : ""}{c.toFixed(0)}%</span>;
}
const Yes = ({ ok, no = "No" }: { ok: boolean; no?: string }) => (
  <span className={ok ? "text-green-600" : "text-amber-600"}>{ok ? "Yes" : no}</span>
);

export function AiVisibilityPage() {
  const [days, setDays] = useState<number>(30);
  const [siteId, setSiteId] = useState("all");
  const sites = useSites();
  const today = new Date();
  const since = iso(shift(today, days * 2));
  const ai = useQuery({ queryKey: ["ai-ref", since], queryFn: () => getAiReferrals(since) });
  const org = useQuery({ queryKey: ["organic-daily", since], queryFn: () => getOrganicDaily(since) });
  const ready = useQuery({ queryKey: ["ai-ready"], queryFn: getAiReadiness });
  const curStart = iso(shift(today, days - 1));
  const prevStart = iso(shift(today, days * 2 - 1));

  const m = useMemo(() => {
    if (!ai.data || !org.data || !sites.data) return null;
    const names = new Map(sites.data.map((s) => [s.id, s.name]));
    const per = new Map<string, { cur: number; prev: number; eng: number; ke: number; org: number; src: Map<string, number> }>();
    for (const s of sites.data) per.set(s.id, { cur: 0, prev: 0, eng: 0, ke: 0, org: 0, src: new Map() });
    for (const r of ai.data) {
      const o = per.get(r.site_id); if (!o) continue;
      if (r.metric_date >= curStart) { o.cur += Number(r.sessions); o.eng += Number(r.engaged_sessions); o.ke += Number(r.key_events); o.src.set(r.source, (o.src.get(r.source) ?? 0) + Number(r.sessions)); }
      else if (r.metric_date >= prevStart) o.prev += Number(r.sessions);
    }
    for (const r of org.data) { const o = per.get(r.site_id); if (o && r.metric_date >= curStart) o.org += Number(r.sessions); }
    const rows = sites.data.map((s) => { const o = per.get(s.id)!; const top = [...o.src.entries()].sort((a, b) => b[1] - a[1])[0]; return { id: s.id, name: s.name, ...o, top: top ? top[0] : "-" }; }).sort((a, b) => b.cur - a.cur);
    const sel = rows.filter((r) => siteId === "all" || r.id === siteId);
    const ids = new Set(sel.map((r) => r.id));
    const src = new Map<string, { cur: number; prev: number }>();
    const series = new Map<string, number>();
    const pages = new Map<string, { site: string; page: string; n: number }>();
    for (const r of ai.data) {
      if (!ids.has(r.site_id)) continue;
      const inCur = r.metric_date >= curStart;
      const o = src.get(r.source) ?? { cur: 0, prev: 0 };
      if (inCur) o.cur += Number(r.sessions); else if (r.metric_date >= prevStart) o.prev += Number(r.sessions);
      src.set(r.source, o);
      if (inCur) {
        series.set(r.metric_date, (series.get(r.metric_date) ?? 0) + Number(r.sessions));
        const k = r.site_id + r.landing_page; const p = pages.get(k) ?? { site: names.get(r.site_id) ?? "", page: r.landing_page, n: 0 }; p.n += Number(r.sessions); pages.set(k, p);
      }
    }
    const T = sel.reduce((a, r) => ({ cur: a.cur + r.cur, prev: a.prev + r.prev, eng: a.eng + r.eng, ke: a.ke + r.ke, org: a.org + r.org }), { cur: 0, prev: 0, eng: 0, ke: 0, org: 0 });
    const days_: { date: string; sessions: number }[] = [];
    for (let i = days - 1; i >= 0; i--) { const d = iso(shift(today, i)); days_.push({ date: d, sessions: series.get(d) ?? 0 }); }
    return { rows, sel, T, src: [...src.entries()].sort((a, b) => b[1].cur - a[1].cur), series: days_, pages: [...pages.values()].sort((a, b) => b.n - a.n).slice(0, 15) };
  }, [ai.data, org.data, sites.data, siteId, days, curStart, prevStart]);

  const rd = useMemo(() => {
    const names = new Map((sites.data ?? []).map((s) => [s.id, s.name]));
    return (ready.data ?? []).filter((r) => siteId === "all" || r.site_id === siteId).map((r) => ({ ...r, name: names.get(r.site_id) ?? "" })).sort((a, b) => a.name.localeCompare(b.name));
  }, [ready.data, sites.data, siteId]);

  const err = ai.isError || org.isError;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">AI Visibility</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Only measured data: visits that came from AI assistants (GA4) and technical checks of each site. There is no invented "AI visibility score". How often AI answers mention or cite your brand is not measured here yet.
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

      {err && <ErrorState description="Could not load AI data." onRetry={() => { void ai.refetch(); void org.refetch(); }} />}
      {!m && !err && <Skeleton className="h-64 w-full" />}

      {m && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Sessions from AI assistants" value={formatNumber(m.T.cur)} hint={<>vs previous <Delta cur={m.T.cur} prev={m.T.prev} /></>} />
            <StatCard label="Share of organic sessions" value={m.T.org ? `${((m.T.cur / m.T.org) * 100).toFixed(1)}%` : "-"} hint="AI sessions / organic sessions" />
            <StatCard label="Engaged AI sessions" value={m.T.cur ? `${((m.T.eng / m.T.cur) * 100).toFixed(0)}%` : "-"} hint={`${formatNumber(m.T.eng)} of ${formatNumber(m.T.cur)}`} />
            <StatCard label="Key events from AI visits" value={formatNumber(m.T.ke)} hint="GA4 key events" />
          </div>

          <Card>
            <CardHeader><CardTitle>AI sessions per day</CardTitle></CardHeader>
            <CardContent>
              <div className="h-48 w-full">
                <ResponsiveContainer>
                  <LineChart data={m.series}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(v: string) => v.slice(5)} />
                    <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                    <Tooltip />
                    <Line type="monotone" dataKey="sessions" name="AI sessions" stroke="hsl(262 83% 58%)" dot={false} strokeWidth={2} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>By AI source</CardTitle></CardHeader>
              <CardContent>
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-border text-left text-xs text-muted-foreground"><th className="py-2">Source</th><th className="text-right">Sessions</th><th className="text-right">vs prev</th></tr></thead>
                  <tbody>
                    {m.src.map(([k, v]) => (<tr key={k} className="border-b border-border/60"><td className="py-2">{k}</td><td className="text-right tabular-nums">{formatNumber(v.cur)}</td><td className="text-right"><Delta cur={v.cur} prev={v.prev} /></td></tr>))}
                    {m.src.length === 0 && <tr><td className="py-3 text-muted-foreground" colSpan={3}>No AI visits in this period.</td></tr>}
                  </tbody>
                </table>
                <p className="mt-3 text-xs text-muted-foreground">Only visits whose referrer is an AI assistant are counted (so far only ChatGPT, Gemini and Perplexity appeared). Many AI answers send no referrer, so real AI-driven visits are likely higher.</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Pages AI visitors land on</CardTitle></CardHeader>
              <CardContent>
                <table className="w-full text-sm">
                  <tbody>
                    {m.pages.map((p) => (<tr key={p.site + p.page} className="border-b border-border/60"><td className="max-w-[260px] truncate py-1.5" dir="auto" title={p.page}>{p.page}</td>{siteId === "all" && <td className="px-2 text-xs text-muted-foreground">{p.site}</td>}<td className="text-right tabular-nums">{p.n}</td></tr>))}
                    {m.pages.length === 0 && <tr><td className="py-3 text-muted-foreground">No AI visits in this period.</td></tr>}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader><CardTitle>AI traffic by site</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead><tr className="border-b border-border text-left text-xs text-muted-foreground"><th className="py-2">Site</th><th className="text-right">AI sessions</th><th className="text-right">vs prev</th><th className="text-right">% of organic</th><th className="px-3">Top source</th><th className="text-right">Key events</th></tr></thead>
                <tbody>
                  {m.rows.map((r) => (
                    <tr key={r.id} className="border-b border-border/60">
                      <td className="py-2 font-medium">{r.name}</td>
                      <td className="text-right tabular-nums">{formatNumber(r.cur)}</td>
                      <td className="text-right"><Delta cur={r.cur} prev={r.prev} /></td>
                      <td className="text-right tabular-nums">{r.org ? `${((r.cur / r.org) * 100).toFixed(1)}%` : "-"}</td>
                      <td className="px-3">{r.top}</td>
                      <td className="text-right tabular-nums">{formatNumber(r.ke)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </>
      )}

      <Card>
        <CardHeader><CardTitle>AI readiness checks (can AI crawlers reach the site?)</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          {ready.isLoading && <Skeleton className="h-24 w-full" />}
          <table className="w-full min-w-[900px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="py-2">Site</th>
                {BOTS.map(([b, l]) => (<th key={b} className="px-2" title={b}>{l}</th>))}
                <th className="px-2">llms.txt</th>
                <th className="px-2">Pages with schema</th>
                <th className="px-2">Bot test (GPTBot / Claude / Perplexity)</th>
              </tr>
            </thead>
            <tbody>
              {rd.map((r) => (
                <tr key={r.site_id} className="border-b border-border/60">
                  <td className="py-2 font-medium">{r.name}</td>
                  {BOTS.map(([b]) => (<td key={b} className="px-2"><Yes ok={r.bots?.[b] === "allowed"} no={r.bots?.[b] ?? "?"} /></td>))}
                  <td className="px-2"><Yes ok={r.llms_txt} no="Missing" /></td>
                  <td className="px-2 tabular-nums">{r.pages_schema}/{r.pages_checked}</td>
                  <td className="px-2 text-xs">
                    {["GPTBot", "ClaudeBot", "PerplexityBot"].map((b, i) => { const c = r.bot_fetch?.[b]; return (<span key={b}>{i > 0 && " / "}<span className={c === 200 ? "text-green-600" : "text-amber-600"}>{c}</span></span>); })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
            <li>First columns: does robots.txt allow that AI crawler ("Yes" = not blocked). Read from each site's real robots.txt.</li>
            <li>llms.txt is an optional, emerging file. No AI provider has confirmed it affects results, so "Missing" is a low-priority note, not a problem.</li>
            <li>Bot test: we requested the homepage using each bot's name. 200 = reached. 403 or 429 = the site's firewall (for example Cloudflare) refused or rate-limited. It is a test from our server with a fake bot name, so a refusal can also be the firewall rejecting an impersonator. Treat 403/429 as "worth checking in the firewall", not as proof.</li>
            <li>Schema: share of crawled pages (200 OK) that have structured data. Readiness checks run on demand (last run {rd[0] ? new Date(rd[0].checked_at).toLocaleDateString() : "-"}).</li>
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Not measured yet</CardTitle></CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          <ul className="list-disc space-y-1 pl-5">
            <li>Brand mentions and citations inside ChatGPT, Gemini or Perplexity answers. This needs a citation-tracking service or API key and is planned last. No numbers are shown until real data exists.</li>
            <li>Google AI Overviews and AI Mode: Google counts them inside normal Search results and the Search Console API does not separate them, so they cannot be split out here.</li>
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
