import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useSites } from "@/lib/hooks";
import { getLabSpeed, getOrganicLanding, getTechChecks, getTechCrawl, getUxDevice, type TechCheck } from "@/lib/extra-api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import { formatNumber } from "@/lib/format";

type Status = "ok" | "warn" | "bad" | "na";
const iso = (d: Date) => d.toISOString().slice(0, 10);
const COLOR: Record<Status, string> = { ok: "bg-green-500", warn: "bg-amber-500", bad: "bg-red-500", na: "bg-muted-foreground/40" };
const Dot = ({ s }: { s: Status }) => <span className={`inline-block h-2.5 w-2.5 rounded-full ${COLOR[s]}`} />;

interface Check { label: string; status: Status; value: string; todo?: string }

function serverChecks(t: TechCheck["data"] | undefined): Check[] {
  if (!t) return [];
  const sec = t.security_headers ?? [];
  return [
    { label: "HTTP redirects to HTTPS", status: t.http_to_https ? "ok" : "bad", value: t.http_to_https ? "Yes" : "No", todo: "Force HTTPS: redirect every http:// URL to its https:// version (301) in hosting or .htaccess." },
    { label: "www / non-www consistent", status: t.alt_host_ok === null ? "na" : t.alt_host_ok ? "ok" : "bad", value: t.alt_host_detail, todo: "Pick one version and 301-redirect the other to it, so Google does not see two copies of the site." },
    { label: "robots.txt", status: t.robots_status === 200 ? "ok" : "bad", value: `HTTP ${t.robots_status}`, todo: "Make /robots.txt return 200 and list the sitemap." },
    { label: "Sitemap listed in robots.txt and reachable", status: t.sitemap_in_robots && t.sitemap_status === 200 ? "ok" : "bad", value: t.sitemap_in_robots ? `HTTP ${t.sitemap_status}, ${t.sitemap_entries} entries` : "No Sitemap line", todo: "Add 'Sitemap: https://yoursite/sitemap_index.xml' to robots.txt and submit it in Search Console." },
    { label: "Missing pages return a real 404/410", status: t.not_found_status === 404 || t.not_found_status === 410 ? "ok" : t.not_found_status === 200 ? "bad" : "warn", value: `HTTP ${t.not_found_status}`, todo: t.not_found_status === 200 ? "Missing URLs return 200 (soft 404). Make them return 404." : "Check how non-existing URLs are handled; they should end in 404 or 410." },
    { label: "Response time of homepage (TTFB)", status: t.ttfb_ms < 600 ? "ok" : t.ttfb_ms < 1000 ? "warn" : "bad", value: `${formatNumber(t.ttfb_ms)} ms`, todo: "Slow server response: enable page caching, check hosting plan, reduce plugins. Under 600 ms is good." },
    { label: "Text compression", status: t.compression === "none" ? "bad" : "ok", value: t.compression, todo: "Enable Brotli or Gzip compression on the server." },
    { label: "Security headers (HSTS, nosniff, referrer policy)", status: sec.length >= 3 ? "ok" : "warn", value: sec.length ? sec.join(", ") : "none", todo: "Optional hardening: add Strict-Transport-Security, X-Content-Type-Options and Referrer-Policy headers. Low SEO impact." },
  ];
}

export function TechnicalPage() {
  const sites = useSites();
  const tech = useQuery({ queryKey: ["tech-checks"], queryFn: getTechChecks });
  const lab = useQuery({ queryKey: ["lab-speed"], queryFn: getLabSpeed });
  const ux = useQuery({ queryKey: ["ux-device"], queryFn: getUxDevice });
  const crawl = useQuery({ queryKey: ["tech-crawl"], queryFn: getTechCrawl });
  const since = iso(new Date(Date.now() - 29 * 864e5));
  const landing = useQuery({ queryKey: ["organic-landing-30", since], queryFn: () => getOrganicLanding(since) });
  const [siteId, setSiteId] = useState<string>("");

  const loaded = sites.data && tech.data && lab.data && ux.data && crawl.data && landing.data;
  const rows = useMemo(() => {
    if (!loaded) return [];
    return sites.data!.map((s) => {
      const t = tech.data!.find((x) => x.site_id === s.id)?.data;
      const l = lab.data!.find((x) => x.site_id === s.id)?.data;
      const checks = serverChecks(t);
      const cr = crawl.data!.filter((r) => r.site_id === s.id);
      const dev = ux.data!.filter((r) => r.site_id === s.id && r.channel === "organic");
      const mob = dev.find((d) => d.device === "mobile"), desk = dev.find((d) => d.device === "desktop");
      return { id: s.id, name: s.name, checks, failing: checks.filter((c) => c.status === "bad").length, t, l, cr, mob, desk, dev };
    }).sort((a, b) => b.failing - a.failing || a.name.localeCompare(b.name));
  }, [loaded, sites.data, tech.data, lab.data, ux.data, crawl.data]);

  const cur = rows.find((r) => r.id === siteId) ?? rows[0];
  const eng = (d?: { sessions: number; engaged_sessions: number }) => (d && d.sessions ? `${((d.engaged_sessions / d.sessions) * 100).toFixed(0)}%` : "-");
  const err = tech.isError || lab.isError || ux.isError || crawl.isError || landing.isError;

  const detail = useMemo(() => {
    if (!cur || !landing.data) return null;
    const c = cur.cr;
    const ok = c.filter((r) => r.status_code === 200);
    const n = (f: (r: (typeof c)[number]) => boolean) => c.filter(f).length;
    const crawlChecks: Check[] = [
      { label: "Pages returning 4xx/5xx", status: n((r) => (r.status_code ?? 0) >= 400) ? "bad" : "ok", value: String(n((r) => (r.status_code ?? 0) >= 400)), todo: "Fix or redirect these pages and remove them from the sitemap." },
      { label: "Sitemap URLs that redirect", status: n((r) => !!r.redirected) ? "warn" : "ok", value: String(n((r) => !!r.redirected)), todo: "Put the final URL in the sitemap." },
      { label: "Noindex pages in sitemap", status: n((r) => !!r.noindex) ? "bad" : "ok", value: String(n((r) => !!r.noindex)), todo: "Remove noindex or remove the page from the sitemap." },
      { label: "Pages with canonical pointing to another URL", status: ok.filter((r) => r.canonical && r.canonical.replace(/\/$/, "") !== r.url.replace(/\/$/, "")).length ? "warn" : "ok", value: String(ok.filter((r) => r.canonical && r.canonical.replace(/\/$/, "") !== r.url.replace(/\/$/, "")).length), todo: "Check each one is intentional (see Problem Pages for the list)." },
      { label: "Pages without structured data", status: ok.filter((r) => !r.has_schema).length ? "warn" : "ok", value: `${ok.filter((r) => !r.has_schema).length} of ${ok.length}`, todo: "Add schema (Article, Product, LocalBusiness, FAQ as fits)." },
      { label: "Pages without mobile viewport tag", status: ok.filter((r) => r.has_viewport === false).length ? "bad" : "ok", value: `${ok.filter((r) => r.has_viewport === false).length} of ${ok.length}`, todo: "Add <meta name='viewport' content='width=device-width, initial-scale=1'> so pages display properly on phones." },
      { label: "Images without alt text", status: ok.reduce((a, r) => a + (r.img_no_alt ?? 0), 0) ? "warn" : "ok", value: `${ok.reduce((a, r) => a + (r.img_no_alt ?? 0), 0)} of ${ok.reduce((a, r) => a + (r.img_total ?? 0), 0)}`, todo: "Add alt text (full list per page in Problem Pages)." },
    ];
    const lp = new Map<string, { page: string; s: number; e: number }>();
    for (const r of landing.data) {
      if (r.site_id !== cur.id) continue;
      const o = lp.get(r.landing_page) ?? { page: r.landing_page, s: 0, e: 0 };
      o.s += Number(r.sessions); o.e += Number(r.engaged_sessions); lp.set(r.landing_page, o);
    }
    const weak = [...lp.values()].filter((p) => p.s >= 10 && p.e / p.s < 0.4).sort((a, b) => b.s - a.s).slice(0, 8);
    return { crawlChecks, crawled: c.length, weak };
  }, [cur, landing.data]);

  const Row = ({ c }: { c: Check }) => (
    <tr className="border-b border-border/60 align-top">
      <td className="py-2 pr-2"><Dot s={c.status} /></td>
      <td className="py-2 pr-3 font-medium">{c.label}</td>
      <td className="py-2 pr-3" dir="auto">{c.value}</td>
      <td className="py-2 text-xs text-muted-foreground">{c.status === "ok" || c.status === "na" ? "" : c.todo}</td>
    </tr>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Technical &amp; UX</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          How healthy each site is technically, and how visitors experience it. Page-by-page lists stay in <Link className="text-primary hover:underline" to="/problems">Problem Pages</Link>; here you see the site-level checks and what to do.
        </p>
      </div>
      {err && <ErrorState description="Could not load technical data." onRetry={() => { void tech.refetch(); void lab.refetch(); }} />}
      {!loaded && !err && <Skeleton className="h-64 w-full" />}
      {loaded && cur && detail && (
        <>
          <Card>
            <CardHeader><CardTitle>All sites (click a site for details)</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2">Site</th><th className="px-2 text-right">Server checks failing</th><th className="px-2 text-right">TTFB</th>
                    <th className="px-2 text-right">Mobile speed score*</th><th className="px-2 text-right">Mobile share of organic</th>
                    <th className="px-2 text-right">Engagement mobile / desktop</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const tot = r.dev.reduce((a, d) => a + Number(d.sessions), 0);
                    return (
                      <tr key={r.id} onClick={() => setSiteId(r.id)} className={`cursor-pointer border-b border-border/60 hover:bg-muted/50 ${cur.id === r.id ? "bg-primary/10" : ""}`}>
                        <td className="py-2 font-medium">{r.name}</td>
                        <td className="px-2 text-right tabular-nums">{r.failing ? <span className="text-red-600">{r.failing}</span> : <span className="text-green-600">0</span>}</td>
                        <td className="px-2 text-right tabular-nums">{r.t ? `${formatNumber(r.t.ttfb_ms)} ms` : "-"}</td>
                        <td className="px-2 text-right tabular-nums">{r.l?.perf !== undefined ? r.l.perf : <span className="text-muted-foreground">n/a</span>}</td>
                        <td className="px-2 text-right tabular-nums">{tot && r.mob ? `${((Number(r.mob.sessions) / tot) * 100).toFixed(0)}%` : "-"}</td>
                        <td className="px-2 text-right tabular-nums">{eng(r.mob)} / {eng(r.desk)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-3 text-xs text-muted-foreground">*Lab test run from our server with simulated slow phone (Lighthouse). Indicative only, not real-visitor data. Sites that block our test browser show n/a.</p>
            </CardContent>
          </Card>

          <h2 className="text-lg font-semibold">{cur.name}</h2>

          <Card>
            <CardHeader><CardTitle>Server &amp; security</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm"><tbody>{cur.checks.map((c) => <Row key={c.label} c={c} />)}</tbody></table>
              <p className="mt-2 text-xs text-muted-foreground">Live checks of the homepage, robots.txt and sitemap{cur.t ? `; server: ${cur.t.server || "unknown"}` : ""}. Snapshot, not scheduled.</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Crawl health ({formatNumber(detail.crawled)} pages crawled)</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm"><tbody>{detail.crawlChecks.map((c) => <Row key={c.label} c={c} />)}</tbody></table>
              <p className="mt-2 text-xs text-muted-foreground">From our own crawler of the sitemap. Open Problem Pages for the exact pages.</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Speed (lab test, mobile)</CardTitle></CardHeader>
            <CardContent>
              {cur.l?.error && <p className="text-sm text-amber-600">{cur.l.error} Ask the host to allow the test, or check this site in PageSpeed Insights (pagespeed.web.dev) yourself.</p>}
              {cur.l && !cur.l.error && (
                <>
                  <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
                    {[
                      ["Performance", `${cur.l.perf}/100`], ["LCP (main content)", `${((cur.l.lcp_ms ?? 0) / 1000).toFixed(1)} s`], ["Layout shift (CLS)", String(cur.l.cls)],
                      ["Blocking time (TBT)", `${formatNumber(cur.l.tbt_ms ?? 0)} ms`], ["Page weight", `${((cur.l.weight_kb ?? 0) / 1024).toFixed(1)} MB`], ["Requests", String(cur.l.requests)],
                    ].map(([k, v]) => (
                      <div key={k} className="rounded-md border border-border p-3"><div className="text-xs text-muted-foreground">{k}</div><div className="text-lg font-semibold">{v}</div></div>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">Good targets: LCP under 2.5 s, CLS under 0.1, page weight under 2 MB. Scores also: SEO {cur.l.seo}, accessibility {cur.l.a11y}, best practices {cur.l.bp}.</p>
                  {cur.l.opps && cur.l.opps.length > 0 && (
                    <div className="mt-3">
                      <div className="text-sm font-medium">What to do (biggest savings first)</div>
                      <ul className="mt-1 list-disc pl-5 text-sm">
                        {cur.l.opps.map((o) => <li key={o.id}>{o.title}{o.kb ? `, about ${o.kb} KB` : ""}{o.ms ? `, about ${(o.ms / 1000).toFixed(1)} s` : ""}</li>)}
                      </ul>
                    </div>
                  )}
                </>
              )}
              {!cur.l && <p className="text-sm text-muted-foreground">No test yet.</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>User experience (last 30 days, GA4)</CardTitle></CardHeader>
            <CardContent className="space-y-4 overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead><tr className="border-b border-border text-left text-xs text-muted-foreground"><th className="py-2">Device (organic search)</th><th className="text-right">Sessions</th><th className="text-right">Engaged</th><th className="text-right">Avg. time</th><th className="text-right">Key events</th></tr></thead>
                <tbody>
                  {cur.dev.sort((a, b) => b.sessions - a.sessions).map((d) => (
                    <tr key={d.device} className="border-b border-border/60"><td className="py-2 capitalize">{d.device}</td><td className="text-right tabular-nums">{formatNumber(d.sessions)}</td><td className="text-right tabular-nums">{eng(d)}</td><td className="text-right tabular-nums">{Math.round(Number(d.avg_duration))} s</td><td className="text-right tabular-nums">{formatNumber(d.key_events)}</td></tr>
                  ))}
                </tbody>
              </table>
              {cur.mob && cur.desk && cur.mob.sessions >= 20 && cur.desk.sessions >= 20 && cur.mob.engaged_sessions / cur.mob.sessions < 0.8 * (cur.desk.engaged_sessions / cur.desk.sessions) && (
                <p className="text-sm text-amber-600">Mobile visitors engage clearly less than desktop ({eng(cur.mob)} vs {eng(cur.desk)}). What to do: open the site on a phone, check the top landing pages for slow loading, hard-to-tap buttons, popups or a hidden WhatsApp button.</p>
              )}
              <div>
                <div className="text-sm font-medium">Organic landing pages with low engagement (10+ sessions, under 40% engaged)</div>
                {detail.weak.length === 0 ? <p className="text-sm text-muted-foreground">None.</p> : (
                  <table className="mt-1 w-full text-sm"><tbody>
                    {detail.weak.map((p) => (<tr key={p.page} className="border-b border-border/60"><td className="max-w-[420px] truncate py-1.5" dir="auto" title={p.page}>{p.page}</td><td className="text-right tabular-nums">{p.s} sessions</td><td className="text-right tabular-nums">{((p.e / p.s) * 100).toFixed(0)}% engaged</td></tr>))}
                  </tbody></table>
                )}
                <p className="mt-1 text-xs text-muted-foreground">What to do: make sure the page answers the search intent in the first screen and has a clear WhatsApp / contact button.</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Not measured</CardTitle></CardHeader>
            <CardContent>
              <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                <li>Real-visitor Core Web Vitals (Google CrUX data): needs a free Google API key that is not set up here.</li>
                <li>Search Console "mobile usability" and "page experience" reports: Google removed them from Search Console and no API exists. The mobile checks above come from our crawler and the lab test.</li>
                <li>Heatmaps, scroll depth and click behavior: not collected (needs a tool like Clarity).</li>
                <li>Bounce rate: GA4 reports engagement instead; we show the engaged share.</li>
              </ul>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
