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
const TODO: Record<string, string> = {
  broken_page: "Fix the page or redirect it to a working one; remove it from the sitemap if deleted.",
  redirect_in_sitemap: "Put the final URL in the sitemap instead of the redirecting one.",
  missing_title: "Add a unique title (30-60 characters) with the main keyword.",
  title_too_long: "Shorten the title to about 60 characters so Google does not cut it.",
  title_too_short: "Write a more descriptive title (30-60 characters).",
  duplicate_title: "Give each page its own unique title.",
  missing_description: "Add a meta description (120-160 characters) that makes people click.",
  description_too_long: "Shorten the meta description to about 160 characters.",
  duplicate_description: "Write a unique meta description for each page.",
  missing_h1: "Add one clear H1 heading to the page.",
  multiple_h1: "Keep one H1; turn the other headings into H2/H3.",
  noindex_in_sitemap: "Either remove noindex (if the page should rank) or remove it from the sitemap.",
  missing_canonical: "Add a canonical tag pointing to the page's own URL.",
  canonical_other_url: "Check that the canonical should really point elsewhere; if the page should rank, point it to itself.",
  thin_content: "Add useful content (text, details, FAQ) or merge/remove the page.",
  images_missing_alt: "Add a short descriptive alt text to each image (helps image search and accessibility).",
  no_schema: "Add structured data (Product, Article, LocalBusiness or FAQ as fits).",
  links_to_broken_page: "Update or remove the broken links on this page.",
  indexing_url_is_unknown_to_google: "Google has not discovered it yet: request indexing in Search Console and link to it from other pages.",
  indexing_alternate_page_with_proper_canonical_tag: "Usually fine (a duplicate pointing to the main page). Only act if this URL should rank by itself.",
};
const decodeURIComponentSafe = (v: string) => { try { return decodeURIComponent(v); } catch { return v; } };
const todoOf = (r: ProblemRow) => TODO[r.code] ?? (r.source === "indexing" ? "Open the URL in Search Console URL Inspection and check the reason." : "Review this page.");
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

  const names = useMemo(() => new Map((sites.data ?? []).map((s) => [s.id, s.name])), [sites.data]);

  const model = useMemo(() => {
    if (!problems.data) return null;
    const bySite = new Map<string, { high: number; medium: number; low: number; urls: Set<string> }>();
    for (const s of sites.data ?? []) bySite.set(s.id, { high: 0, medium: 0, low: 0, urls: new Set() });
    for (const r of problems.data) {
      if (source !== "all" && r.source !== source) continue;
      const o = bySite.get(r.site_id);
      if (!o) continue;
      if (r.severity !== "ok") o[r.severity]++;
      o.urls.add(r.url);
    }
    const siteRows = [...bySite.entries()]
      .map(([id, o]) => ({ id, name: names.get(id) ?? "", ...o, pages: o.urls.size, total: o.high + o.medium + o.low }))
      .sort((a, b) => b.high - a.high || b.total - a.total);
    const scoped = problems.data.filter((r) => (siteId === "all" || r.site_id === siteId) && (source === "all" || r.source === source) && (sev === "all" || r.severity === sev));
    const groups = new Map<string, { key: string; label: string; todo: string; sev: ProblemRow["severity"]; source: string; rows: ProblemRow[] }>();
    for (const r of scoped) {
      const k = r.source + "|" + r.code + "|" + labelOf(r);
      const g = groups.get(k) ?? { key: k, label: labelOf(r), todo: todoOf(r), sev: r.severity, source: r.source, rows: [] };
      g.rows.push(r);
      groups.set(k, g);
    }
    const list = [...groups.values()].sort((a, b) => SEV_ORDER[a.sev] - SEV_ORDER[b.sev] || b.rows.length - a.rows.length);
    const pages = new Set(scoped.map((r) => r.site_id + r.url));
    return {
      siteRows,
      list,
      total: scoped.length,
      pages: pages.size,
      high: scoped.filter((r) => r.severity === "high").length,
      medium: scoped.filter((r) => r.severity === "medium").length,
      low: scoped.filter((r) => r.severity === "low").length,
    };
  }, [problems.data, sites.data, names, siteId, sev, source]);

  const crawl = useMemo(() => {
    const rows = (progress.data ?? []).filter((r) => siteId === "all" || r.site_id === siteId);
    return { done: rows.filter((r) => r.crawled_at).length, total: rows.length };
  }, [progress.data, siteId]);

  async function exportXlsx() {
    if (!model) return;
    const all = (problems.data ?? []).filter((r) => siteId === "all" || r.site_id === siteId).sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity]);
    const sevAr = { high: "High", medium: "Medium", low: "Low", ok: "OK" } as const;
    const issuesSheet = [["Site", "Page URL", "Type", "Issue", "Severity", "What to do", "Details"], ...all.map((r) => [names.get(r.site_id) ?? "", r.url, r.source === "indexing" ? "Indexing (Search Console)" : "On-page", labelOf(r), sevAr[r.severity], todoOf(r), r.detail ?? ""])];
    const sum = new Map<string, number>();
    for (const r of all) { const k = `${names.get(r.site_id) ?? ""}|${r.source === "indexing" ? "Indexing" : "On-page"}|${labelOf(r)}|${sevAr[r.severity]}|${todoOf(r)}`; sum.set(k, (sum.get(k) ?? 0) + 1); }
    const summary = [["Site", "Type", "Issue", "Severity", "What to do", "Pages"], ...[...sum.entries()].map(([k, n]) => [...k.split("|"), n] as (string | number)[])];
    const blob = await buildXlsx([
      { name: "Summary", rows: summary, widths: [22, 12, 44, 10, 70, 10] },
      { name: "Issues", rows: issuesSheet, widths: [22, 70, 22, 44, 10, 70, 60] },
    ]);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `problem-pages-${new Date().toISOString().slice(0, 10)}.xlsx`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const sel = "h-8 rounded-md border border-border bg-card px-2 text-sm";
  const dot = (v: string) => (v === "high" ? "bg-red-500" : v === "medium" ? "bg-amber-500" : "bg-sky-500");
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Problem Pages</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Start with the worst site, then work through the problem list top to bottom. Each problem says what to do and lists its pages.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Type" className={sel} value={source} onChange={(e) => setSource(e.target.value)}>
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
            <StatCard label="Pages with problems" value={formatNumber(model.pages)} />
            <StatCard label="High" value={formatNumber(model.high)} hint="fix first" />
            <StatCard label="Medium" value={formatNumber(model.medium)} />
            <StatCard label="Low" value={formatNumber(model.low)} />
          </div>

          <Card>
            <CardHeader><CardTitle>Sites, worst first (click a site to see only its problems)</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-3">Site</th>
                    <th className="px-2 text-right">Pages with problems</th>
                    <th className="px-2 text-right">High</th>
                    <th className="px-2 text-right">Medium</th>
                    <th className="px-2 text-right">Low</th>
                    <th className="px-2 text-right">Total problems</th>
                  </tr>
                </thead>
                <tbody>
                  <tr onClick={() => setSiteId("all")} className={`cursor-pointer border-b border-border/60 hover:bg-muted/50 ${siteId === "all" ? "bg-primary/10" : ""}`}>
                    <td className="py-2 pr-3 font-medium">All sites</td>
                    <td colSpan={5} />
                  </tr>
                  {model.siteRows.map((r) => (
                    <tr key={r.id} onClick={() => setSiteId(r.id)} className={`cursor-pointer border-b border-border/60 hover:bg-muted/50 ${siteId === r.id ? "bg-primary/10" : ""}`}>
                      <td className="py-2 pr-3 font-medium">{r.name}</td>
                      <td className="px-2 text-right tabular-nums">{formatNumber(r.pages)}</td>
                      <td className="px-2 text-right tabular-nums text-red-600">{formatNumber(r.high)}</td>
                      <td className="px-2 text-right tabular-nums text-amber-600">{formatNumber(r.medium)}</td>
                      <td className="px-2 text-right tabular-nums text-sky-600">{formatNumber(r.low)}</td>
                      <td className="px-2 text-right tabular-nums font-medium">{formatNumber(r.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <div>
            <h2 className="mb-2 text-base font-semibold">
              Problems to fix{siteId === "all" ? " (all sites)" : ` (${names.get(siteId)})`}: {formatNumber(model.list.length)} types, {formatNumber(model.total)} total
            </h2>
            {model.list.length === 0 && <p className="text-sm text-muted-foreground">No problems found for this filter.</p>}
            <div className="space-y-2">
              {model.list.map((g, gi) => (
                <details key={g.key} open={gi < 2} className="rounded-lg border border-border bg-card">
                  <summary className="flex cursor-pointer flex-wrap items-center gap-2 px-4 py-3">
                    <span className={`inline-block h-2.5 w-2.5 rounded-full ${dot(g.sev)}`} />
                    <span className="font-medium">{g.label}</span>
                    <span className={`rounded px-2 py-0.5 text-xs ${SEV_CLASS[g.sev] ?? ""}`}>{g.sev}</span>
                    <span className="rounded bg-muted px-2 py-0.5 text-xs">{formatNumber(g.rows.length)} {g.rows.length === 1 ? "page" : "pages"}</span>
                    {g.source === "indexing" && (
                      <span className="rounded border border-amber-500/40 px-2 py-0.5 text-xs text-amber-600">Search Console data, unverified: recheck in Search Console</span>
                    )}
                  </summary>
                  <div className="border-t border-border px-4 py-3">
                    <p className="mb-3 text-sm"><b>What to do:</b> {g.todo}</p>
                    <div className="max-h-96 overflow-auto">
                      <table className="w-full min-w-[560px] text-sm">
                        <tbody>
                          {g.rows.slice().sort((a, b) => a.url.localeCompare(b.url)).map((r, i) => (
                            <tr key={r.site_id + r.url + i} className="border-b border-border/60 align-top">
                              <td className="min-w-[260px] break-all py-1.5 pr-3 text-left"><a className="text-primary hover:underline" href={r.url} target="_blank" rel="noreferrer noopener" dir="auto">{decodeURI(r.url).replace(/^https?:\/\//, "")}</a></td>
                              {siteId === "all" && <td className="whitespace-nowrap px-2 text-xs text-muted-foreground">{names.get(r.site_id)}</td>}
                              <td className="max-w-[320px] truncate pl-2 text-xs text-muted-foreground" dir="auto" title={r.detail ?? ""}>{r.source === "onpage" ? decodeURIComponentSafe(r.detail ?? "") : ""}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </details>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
