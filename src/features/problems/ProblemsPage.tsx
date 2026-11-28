import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useSites } from "@/lib/hooks";
import { getCrawlProgress, getProblemPages, type ProblemRow } from "@/lib/extra-api";
import { buildXlsx } from "@/lib/xlsx";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import { formatNumber } from "@/lib/format";

const LABEL: Record<string, string> = {
  broken_page: "Page returns an error (4xx/5xx)",
  redirect_in_sitemap: "Sitemap URL redirects",
  missing_title: "Missing title",
  title_too_long: "Title too long",
  title_too_short: "Title too short",
  duplicate_title: "Duplicate title",
  missing_description: "Missing meta description",
  description_too_long: "Meta description too long",
  duplicate_description: "Duplicate meta description",
  missing_h1: "Missing H1",
  multiple_h1: "Multiple H1",
  noindex_in_sitemap: "Noindex page in sitemap",
  missing_canonical: "Missing canonical",
  canonical_other_url: "Canonical points elsewhere",
  thin_content: "Thin content",
  images_missing_alt: "Images without alt",
  no_schema: "No structured data",
  links_to_broken_page: "Links to broken pages",
};
const labelOf = (r: ProblemRow) =>
  r.source === "indexing" ? `Indexing: ${r.detail?.split(" | ")[0] ?? r.code}` : (LABEL[r.code] ?? r.code);
const SEV_ORDER = { high: 0, medium: 1, low: 2, ok: 3 } as const;
const SEV_CLASS: Record<string, string> = {
  high: "bg-red-500/15 text-red-600",
  medium: "bg-amber-500/15 text-amber-600",
  low: "bg-sky-500/15 text-sky-600",
};

export function ProblemsPage() {
  const sites = useSites();
  const problems = useQuery({ queryKey: ["problem-pages"], queryFn: getProblemPages });
  const progress = useQuery({ queryKey: ["crawl-progress"], queryFn: getCrawlProgress });
  const [siteId, setSiteId] = useState("all");
  const [sev, setSev] = useState("all");
  const [source, setSource] = useState("all");
  const [issue, setIssue] = useState("all");
  const [limit, setLimit] = useState(100);

  const names = useMemo(() => new Map((sites.data ?? []).map((s) => [s.id, s.name])), [sites.data]);

  const model = useMemo(() => {
    if (!problems.data) return null;
    const scoped = problems.data.filter((r) => (siteId === "all" || r.site_id === siteId) && (source === "all" || r.source === source));
    const filtered = scoped.filter((r) => (sev === "all" || r.severity === sev) && (issue === "all" || labelOf(r) === issue));
    filtered.sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity] || a.url.localeCompare(b.url));
    const byIssue = new Map<string, { label: string; sev: string; n: number }>();
    for (const r of scoped.filter((x) => sev === "all" || x.severity === sev)) {
      const l = labelOf(r);
      const o = byIssue.get(l) ?? { label: l, sev: r.severity, n: 0 };
      o.n++;
      byIssue.set(l, o);
    }
    const urls = new Set(scoped.map((r) => r.site_id + r.url));
    return {
      filtered,
      issues: [...byIssue.values()].sort((a, b) => SEV_ORDER[a.sev as "high"] - SEV_ORDER[b.sev as "high"] || b.n - a.n),
      high: scoped.filter((r) => r.severity === "high").length,
      medium: scoped.filter((r) => r.severity === "medium").length,
      low: scoped.filter((r) => r.severity === "low").length,
      pagesWithIssues: urls.size,
    };
  }, [problems.data, siteId, sev, source, issue]);

  const crawl = useMemo(() => {
    const rows = (progress.data ?? []).filter((r) => siteId === "all" || r.site_id === siteId);
    return { done: rows.filter((r) => r.crawled_at).length, total: rows.length };
  }, [progress.data, siteId]);

  async function exportXlsx() {
    if (!model) return;
    const all = (problems.data ?? []).filter((r) => siteId === "all" || r.site_id === siteId).sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity]);
    const sevAr = { high: "High", medium: "Medium", low: "Low", ok: "OK" } as const;
    const issuesSheet = [["Site", "Page URL", "Type", "Issue", "Severity", "Details"], ...all.map((r) => [names.get(r.site_id) ?? "", r.url, r.source === "indexing" ? "Indexing" : "On-page", labelOf(r), sevAr[r.severity], r.detail ?? ""])];
    const sum = new Map<string, number>();
    for (const r of all) { const k = `${names.get(r.site_id) ?? ""}|${r.source === "indexing" ? "Indexing" : "On-page"}|${labelOf(r)}|${sevAr[r.severity]}`; sum.set(k, (sum.get(k) ?? 0) + 1); }
    const summary = [["Site", "Type", "Issue", "Severity", "Pages"], ...[...sum.entries()].map(([k, n]) => [...k.split("|"), n] as (string | number)[])];
    const blob = await buildXlsx([
      { name: "Summary", rows: summary, widths: [22, 12, 44, 10, 10] },
      { name: "Issues", rows: issuesSheet, widths: [22, 70, 12, 44, 10, 60] },
    ]);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `problem-pages-${new Date().toISOString().slice(0, 10)}.xlsx`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const sel = "h-8 rounded-md border border-border bg-card px-2 text-sm";
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Problem Pages</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Pages with indexing problems (Search Console) and on-page problems (our crawler of each sitemap).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Site" className={sel} value={siteId} onChange={(e) => { setSiteId(e.target.value); setIssue("all"); setLimit(100); }}>
            <option value="all">All sites</option>
            {sites.data?.map((s) => (<option key={s.id} value={s.id}>{s.name}</option>))}
          </select>
          <select aria-label="Type" className={sel} value={source} onChange={(e) => { setSource(e.target.value); setIssue("all"); }}>
            <option value="all">Indexing + On-page</option>
            <option value="indexing">Indexing only</option>
            <option value="onpage">On-page only</option>
          </select>
          <select aria-label="Severity" className={sel} value={sev} onChange={(e) => setSev(e.target.value)}>
            <option value="all">All severities</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <Button size="sm" onClick={() => void exportXlsx()} disabled={!model}>
            <Download className="h-4 w-4" aria-hidden />
            Export Excel
          </Button>
        </div>
      </div>

      {problems.isError && <ErrorState description="Could not load problem pages." onRetry={() => void problems.refetch()} />}
      {!model && !problems.isError && <Skeleton className="h-64 w-full" />}

      {model && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard label="Pages crawled" value={`${formatNumber(crawl.done)} / ${formatNumber(crawl.total)}`} hint={crawl.done < crawl.total ? "crawl still running" : "all sitemap pages"} />
            <StatCard label="Pages with issues" value={formatNumber(model.pagesWithIssues)} />
            <StatCard label="High" value={formatNumber(model.high)} hint="fix first" />
            <StatCard label="Medium" value={formatNumber(model.medium)} />
            <StatCard label="Low" value={formatNumber(model.low)} />
          </div>

          <Card>
            <CardHeader><CardTitle>Issues by type</CardTitle></CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => { setIssue("all"); setLimit(100); }} className={`rounded-full border px-3 py-1 text-xs ${issue === "all" ? "border-primary bg-primary/10" : "border-border"}`}>All</button>
                {model.issues.map((i) => (
                  <button key={i.label} type="button" onClick={() => { setIssue(i.label); setLimit(100); }} className={`rounded-full border px-3 py-1 text-xs ${issue === i.label ? "border-primary bg-primary/10" : "border-border"}`}>
                    <span className={`mr-1 inline-block h-2 w-2 rounded-full ${i.sev === "high" ? "bg-red-500" : i.sev === "medium" ? "bg-amber-500" : "bg-sky-500"}`} />
                    {i.label} <span className="text-muted-foreground">({formatNumber(i.n)})</span>
                  </button>
                ))}
                {model.issues.length === 0 && <p className="text-sm text-muted-foreground">No issues found for this filter.</p>}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Pages ({formatNumber(model.filtered.length)})</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-3">Page</th>
                    {siteId === "all" && <th className="px-2">Site</th>}
                    <th className="px-2">Issue</th>
                    <th className="px-2">Severity</th>
                    <th className="pl-2">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {model.filtered.slice(0, limit).map((r, i) => (
                    <tr key={r.site_id + r.url + r.code + i} className="border-b border-border/60 align-top">
                      <td className="min-w-[280px] max-w-[380px] break-all py-2 pr-3 text-left"><a className="text-left text-primary hover:underline" href={r.url} target="_blank" rel="noreferrer noopener" dir="auto">{decodeURI(r.url).replace(/^https?:\/\//, "")}</a></td>
                      {siteId === "all" && <td className="px-2 text-xs text-muted-foreground">{names.get(r.site_id)}</td>}
                      <td className="px-2">{labelOf(r)}</td>
                      <td className="px-2"><span className={`rounded px-2 py-0.5 text-xs ${SEV_CLASS[r.severity] ?? ""}`}>{r.severity}</span></td>
                      <td className="pl-2 text-xs text-muted-foreground" dir="auto">{r.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {model.filtered.length > limit && (
                <div className="mt-3"><Button size="sm" variant="secondary" onClick={() => setLimit(limit + 200)}>Show more</Button></div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
