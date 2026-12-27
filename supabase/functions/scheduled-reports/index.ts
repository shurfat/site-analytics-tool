// scheduled-reports: builds the report for every due schedule, stores it with an
// unguessable token, and records the run. Nothing is emailed: the link is what
// travels. Auth: the automation secret. A failure is recorded, never swallowed.

import { requireAutomationSecret } from "../_shared/auth.ts";
import { createAdminClient } from "../_shared/database.ts";
import { normalizeError } from "../_shared/errors.ts";
import { json } from "../_shared/response.ts";

const APP_URL = "https://seo-dash-mohamed.pages.dev";
const DAY = 86_400_000;

interface Schedule {
  id: string;
  site_id: string;
  name: string;
  period_days: number;
  frequency: "weekly" | "monthly";
  day_of_week: number | null;
  day_of_month: number | null;
  hour_utc: number;
  last_run_at: string | null;
}

interface Site {
  id: string;
  name: string;
  domain: string;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const nf = (n: number) => n.toLocaleString("en-US");
const pct = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(1)}%`;

function sumBy<T>(rows: T[], key: (r: T) => string, value: (r: T) => number) {
  const out = new Map<string, number>();
  for (const r of rows) {
    const k = key(r);
    out.set(k, (out.get(k) ?? 0) + value(r));
  }
  return out;
}

/** Weekly schedules run on their day; monthly on their day of month. */
function isDue(s: Schedule, now: Date): boolean {
  const day = now.getUTCDay(); // 0 = Sunday
  const dow = day === 0 ? 7 : day; // 1 = Monday .. 7 = Sunday
  if (s.frequency === "weekly") return s.day_of_week === dow;
  return s.day_of_month === now.getUTCDate();
}

function delta(cur: number, prev: number): string {
  if (!prev) return cur ? "جديد" : "—";
  return pct(((cur - prev) / prev) * 100);
}

function arrow(cur: number, prev: number): string {
  if (!prev) return "";
  return cur >= prev ? "▲" : "▼";
}

interface Payload {
  site: string;
  domain: string;
  period_start: string;
  period_end: string;
  gsc: { clicks: number; impressions: number; ctr: number; position: number };
  gsc_prev: { clicks: number; impressions: number; ctr: number; position: number };
  channels: { channel: string; sessions: number; share: number; prev: number }[];
  events: { name: string; count: number }[];
  queries: { query: string; clicks: number; impressions: number }[];
  pages: { page: string; clicks: number; impressions: number }[];
  total_sessions: number;
}

// Blocks in display order. Captions and visibility are the owner's to change;
// the numbers under them are rebuilt every run.
const BLOCKS = [
  { id: "metrics", caption: "الملخص" },
  { id: "channels", caption: "الجلسات حسب القناة" },
  { id: "events", caption: "الأحداث (واتساب، مكالمات، شراء، نماذج)" },
  { id: "queries", caption: "أعلى الاستعلامات" },
  { id: "pages", caption: "أعلى الصفحات" },
];

/**
 * A regeneration refreshes the numbers and keeps everything the owner wrote:
 * title, intro, block captions, hidden blocks and his own sections. Each part
 * says whether it is generated or manual so the page can label it.
 */
// deno-lint-ignore no-explicit-any
function buildDoc(p: Payload, prev: any, scheduleName: string) {
  // deno-lint-ignore no-explicit-any
  const prevBlocks = new Map<string, any>(
    // deno-lint-ignore no-explicit-any
    (prev?.blocks ?? []).map((b: any) => [b.id, b]),
  );
  return {
    version: 1,
    title: prev?.title || `${p.site} — ${scheduleName}`,
    intro: prev?.intro ?? "",
    site: p.site,
    domain: p.domain,
    period: { start: p.period_start, end: p.period_end },
    blocks: BLOCKS.map((b) => ({
      id: b.id,
      kind: b.id,
      caption: prevBlocks.get(b.id)?.caption ?? b.caption,
      hidden: prevBlocks.get(b.id)?.hidden ?? false,
      source: "generated",
    })),
    // deno-lint-ignore no-explicit-any
    sections: (prev?.sections ?? []).map((sec: any) => ({
      ...sec,
      source: "manual",
    })),
    data: p,
  };
}

function esc(t: string): string {
  return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function shortUrl(u: string): string {
  try {
    const url = new URL(u);
    return decodeURIComponent(url.pathname).slice(0, 60) || "/";
  } catch {
    return u.slice(0, 60);
  }
}

const EVENT_LABELS: Record<string, string> = {
  whatsapp_click: "ضغطات واتساب",
  call_click: "مكالمات",
  purchase: "عمليات شراء",
  form_submit: "نماذج اتُرسلت",
  form_start: "بدأ يكتب في الفورم",
};

function renderHtml(p: Payload, scheduleName: string): string {
  const g = p.gsc;
  const gp = p.gsc_prev;
  const rows = p.channels
    .map(
      (c) => `<tr>
        <td style="padding:7px 6px;border-bottom:1px solid #e5e7eb">${esc(c.channel)}</td>
        <td style="padding:7px 6px;border-bottom:1px solid #e5e7eb;text-align:left">${nf(c.sessions)}</td>
        <td style="padding:7px 6px;border-bottom:1px solid #e5e7eb;text-align:left">${c.share.toFixed(1)}%</td>
        <td style="padding:7px 6px;border-bottom:1px solid #e5e7eb;text-align:left;color:${c.sessions >= c.prev ? "#15803d" : "#b91c1c"}">${arrow(c.sessions, c.prev)} ${delta(c.sessions, c.prev)}</td>
      </tr>`,
    )
    .join("");
  const eventRows = p.events.length
    ? p.events
        .map(
          (e) => `<tr>
            <td style="padding:6px;border-bottom:1px solid #e5e7eb">${esc(EVENT_LABELS[e.name] ?? e.name)}</td>
            <td style="padding:6px;border-bottom:1px solid #e5e7eb;text-align:left">${nf(e.count)}</td>
          </tr>`,
        )
        .join("")
    : `<tr><td colspan="2" style="padding:8px;color:#6b7280">مفيش أحداث مسجلة في الفترة دي.</td></tr>`;
  const queryRows = p.queries.length
    ? p.queries
        .map(
          (q) => `<tr>
            <td style="padding:6px;border-bottom:1px solid #e5e7eb">${esc(q.query)}</td>
            <td style="padding:6px;border-bottom:1px solid #e5e7eb;text-align:left">${nf(q.impressions)}</td>
            <td style="padding:6px;border-bottom:1px solid #e5e7eb;text-align:left">${nf(q.clicks)}</td>
          </tr>`,
        )
        .join("")
    : `<tr><td colspan="3" style="padding:8px;color:#6b7280">مفيش استعلامات في الفترة دي.</td></tr>`;
  const pageRows = p.pages.length
    ? p.pages
        .map(
          (x) => `<tr>
            <td style="padding:6px;border-bottom:1px solid #e5e7eb;direction:ltr;text-align:left">${esc(shortUrl(x.page))}</td>
            <td style="padding:6px;border-bottom:1px solid #e5e7eb;text-align:left">${nf(x.impressions)}</td>
            <td style="padding:6px;border-bottom:1px solid #e5e7eb;text-align:left">${nf(x.clicks)}</td>
          </tr>`,
        )
        .join("")
    : `<tr><td colspan="3" style="padding:8px;color:#6b7280">مفيش صفحات في الفترة دي.</td></tr>`;

  return `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(scheduleName)} — ${esc(p.site)}</title></head>
<body style="margin:0;padding:0;background:#f6f7f9;font-family:-apple-system,Segoe UI,Tahoma,Arial,sans-serif;color:#111827">
<div style="max-width:680px;margin:0 auto;padding:16px">
  <div style="background:#fff;border-radius:12px;padding:20px;border:1px solid #e5e7eb">
    <h1 style="margin:0 0 4px;font-size:20px">${esc(p.site)}</h1>
    <p style="margin:0;color:#6b7280;font-size:13px">من ${p.period_start} إلى ${p.period_end} · ${esc(p.domain)}</p>

    <table style="width:100%;border-collapse:collapse;margin-top:16px;font-size:14px">
      <tr>
        <td style="padding:8px;background:#f9fafb;border-radius:8px">
          <div style="color:#6b7280;font-size:12px">نقرات من جوجل</div>
          <div style="font-size:18px;font-weight:600">${nf(g.clicks)}</div>
          <div style="font-size:12px;color:${g.clicks >= gp.clicks ? "#15803d" : "#b91c1c"}">${arrow(g.clicks, gp.clicks)} ${delta(g.clicks, gp.clicks)}</div>
        </td>
        <td style="width:8px"></td>
        <td style="padding:8px;background:#f9fafb;border-radius:8px">
          <div style="color:#6b7280;font-size:12px">ظهور</div>
          <div style="font-size:18px;font-weight:600">${nf(g.impressions)}</div>
          <div style="font-size:12px;color:${g.impressions >= gp.impressions ? "#15803d" : "#b91c1c"}">${arrow(g.impressions, gp.impressions)} ${delta(g.impressions, gp.impressions)}</div>
        </td>
        <td style="width:8px"></td>
        <td style="padding:8px;background:#f9fafb;border-radius:8px">
          <div style="color:#6b7280;font-size:12px">جلسات الموقع</div>
          <div style="font-size:18px;font-weight:600">${nf(p.total_sessions)}</div>
          <div style="font-size:12px;color:#6b7280">CTR ${(g.ctr * 100).toFixed(1)}% · ترتيب ${g.position.toFixed(1)}</div>
        </td>
      </tr>
    </table>

    <h2 style="font-size:15px;margin:22px 0 8px">الجلسات حسب القناة</h2>
    <table style="width:100%;border-collapse:collapse;font-size:13px">
      <tr style="color:#6b7280;font-size:12px">
        <td style="padding:4px 6px">القناة</td>
        <td style="padding:4px 6px;text-align:left">جلسات</td>
        <td style="padding:4px 6px;text-align:left">النسبة</td>
        <td style="padding:4px 6px;text-align:left">مقابل الفترة السابقة</td>
      </tr>
      ${rows}
    </table>

    <h2 style="font-size:15px;margin:22px 0 8px">الأحداث (واتساب، مكالمات، شراء، نماذج)</h2>
    <table style="width:100%;border-collapse:collapse;font-size:13px">${eventRows}</table>

    <h2 style="font-size:15px;margin:22px 0 8px">أعلى الاستعلامات</h2>
    <table style="width:100%;border-collapse:collapse;font-size:13px">
      <tr style="color:#6b7280;font-size:12px">
        <td style="padding:4px 6px">الاستعلام</td>
        <td style="padding:4px 6px;text-align:left">ظهور</td>
        <td style="padding:4px 6px;text-align:left">نقرات</td>
      </tr>${queryRows}
    </table>

    <h2 style="font-size:15px;margin:22px 0 8px">أعلى الصفحات</h2>
    <table style="width:100%;border-collapse:collapse;font-size:13px">
      <tr style="color:#6b7280;font-size:12px">
        <td style="padding:4px 6px">الصفحة</td>
        <td style="padding:4px 6px;text-align:left">ظهور</td>
        <td style="padding:4px 6px;text-align:left">نقرات</td>
      </tr>${pageRows}
    </table>

    <p style="margin:22px 0 0;color:#6b7280;font-size:11px;line-height:1.6">
      المصدر: Google Search Console وGoogle Analytics 4 للفترة ${p.period_start} – ${p.period_end}،
      ومقارنتها بالفترة اللي قبلها بنفس الطول. الأرقام من الداتا المتزامنة في اللوحة،
      ومفيش أي رقم متوقع أو مقدّر.
    </p>
  </div>
</div>
</body></html>`;
}

Deno.serve(async (req) => {
  try {
    requireAutomationSecret(req);
  } catch (err) {
    const n = normalizeError(err);
    return json(n.status ?? 401, { ok: false, error: n.code });
  }

  const admin = createAdminClient();
  const now = new Date();
  const force = new URL(req.url).searchParams.get("force") === "1";
  const onlySite = new URL(req.url).searchParams.get("site");

  const { data: schedules, error: schedError } = await admin
    .from("report_schedules")
    .select("*")
    .eq("active", true);
  if (schedError) return json(500, { ok: false, error: schedError.message });

  const results: unknown[] = [];

  for (const schedule of (schedules ?? []) as Schedule[]) {
    const due = force || isDue(schedule, now);
    if (!due) continue;
    if (onlySite && schedule.site_id !== onlySite) continue;

    const startedAt = new Date().toISOString();
    const { data: siteRow } = await admin
      .from("sites")
      .select("id,name,domain")
      .eq("id", schedule.site_id)
      .single();
    const site = siteRow as Site | null;
    if (!site) {
      await admin.from("report_runs").insert({
        schedule_id: schedule.id,
        started_at: startedAt,
        finished_at: new Date().toISOString(),
        status: "failed",
        error: "site not found",
      });
      results.push({ schedule: schedule.name, status: "failed" });
      continue;
    }

    try {
      const days = schedule.period_days;
      const end = new Date(Date.now() - DAY);
      const start = new Date(end.getTime() - (days - 1) * DAY);
      const prevEnd = new Date(start.getTime() - DAY);
      const prevStart = new Date(prevEnd.getTime() - (days - 1) * DAY);
      const [startStr, endStr, prevStartStr, prevEndStr] = [
        iso(start),
        iso(end),
        iso(prevStart),
        iso(prevEnd),
      ];

      const [gscCur, gscPrev, chans, prevChans, evts, queries, pages] =
        await Promise.all([
          admin.from("search_daily").select("clicks,impressions,average_position")
            .eq("site_id", site.id).eq("engine", "google")
            .gte("metric_date", startStr).lte("metric_date", endStr),
          admin.from("search_daily").select("clicks,impressions,average_position")
            .eq("site_id", site.id).eq("engine", "google")
            .gte("metric_date", prevStartStr).lte("metric_date", prevEndStr),
          admin.from("channel_daily").select("channel,sessions")
            .eq("site_id", site.id)
            .gte("metric_date", startStr).lte("metric_date", endStr),
          admin.from("channel_daily").select("channel,sessions")
            .eq("site_id", site.id)
            .gte("metric_date", prevStartStr).lte("metric_date", prevEndStr),
          admin.from("channel_event_daily").select("event_name,event_count")
            .eq("site_id", site.id)
            .gte("metric_date", startStr).lte("metric_date", endStr),
          admin.from("search_query_daily").select("query,clicks,impressions")
            .eq("site_id", site.id).eq("engine", "google")
            .gte("metric_date", startStr).lte("metric_date", endStr),
          admin.from("search_page_daily").select("page,clicks,impressions")
            .eq("site_id", site.id).eq("engine", "google")
            .gte("metric_date", startStr).lte("metric_date", endStr),
        ]);
      for (const r of [gscCur, gscPrev, chans, prevChans, evts, queries, pages]) {
        if (r.error) throw new Error(r.error.message);
      }

      // Average position is impression-weighted, the same way Search Console
      // reports it; a plain mean over days would be wrong.
      const tot = (
        rows: { clicks: number; impressions: number; average_position: number | null }[],
      ) => {
        const clicks = rows.reduce((a, r) => a + Number(r.clicks), 0);
        const impressions = rows.reduce((a, r) => a + Number(r.impressions), 0);
        const weighted = rows.reduce(
          (a, r) => a + Number(r.average_position ?? 0) * Number(r.impressions),
          0,
        );
        return {
          clicks,
          impressions,
          ctr: impressions ? clicks / impressions : 0,
          position: impressions ? weighted / impressions : 0,
        };
      };
      const cur = tot(gscCur.data ?? []);
      const prev = tot(gscPrev.data ?? []);

      const curByChannel = sumBy(chans.data ?? [], (r: any) => r.channel, (r: any) => Number(r.sessions));
      const prevByChannel = sumBy(prevChans.data ?? [], (r: any) => r.channel, (r: any) => Number(r.sessions));
      const totalSessions = [...curByChannel.values()].reduce((a, b) => a + b, 0);
      const named = ["Direct", "Organic Search", "AI Assistant", "Referral", "Organic Social", "Unassigned", "Paid Search", "Paid Social"];
      const channelNames = [...curByChannel.keys()].sort((a, b) => {
        const ai = named.indexOf(a), bi = named.indexOf(b);
        if (ai === -1 && bi === -1) return a.localeCompare(b);
        if (ai === -1) return 1;
        if (bi === -1) return -1;
        return ai - bi;
      });

      const eventTotals = sumBy(evts.data ?? [], (r: any) => r.event_name, (r: any) => Number(r.event_count));
      const order = ["whatsapp_click", "call_click", "purchase", "form_submit", "form_start"];

      const qBy = sumBy(queries.data ?? [], (r: any) => r.query, (r: any) => Number(r.impressions));
      const qClicks = sumBy(queries.data ?? [], (r: any) => r.query, (r: any) => Number(r.clicks));
      const topQueries = [...qBy.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
        .map(([query, impressions]) => ({ query, impressions, clicks: qClicks.get(query) ?? 0 }));

      const pBy = sumBy(pages.data ?? [], (r: any) => r.page, (r: any) => Number(r.impressions));
      const pClicks = sumBy(pages.data ?? [], (r: any) => r.page, (r: any) => Number(r.clicks));
      const topPages = [...pBy.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
        .map(([page, impressions]) => ({ page, impressions, clicks: pClicks.get(page) ?? 0 }));

      const payload: Payload = {
        site: site.name,
        domain: site.domain,
        period_start: startStr,
        period_end: endStr,
        gsc: cur,
        gsc_prev: prev,
        channels: channelNames.map((c) => ({
          channel: c,
          sessions: curByChannel.get(c) ?? 0,
          share: totalSessions ? ((curByChannel.get(c) ?? 0) / totalSessions) * 100 : 0,
          prev: prevByChannel.get(c) ?? 0,
        })),
        events: [...eventTotals.entries()]
          .sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
          .map(([name, count]) => ({ name, count })),
        queries: topQueries,
        pages: topPages,
        total_sessions: totalSessions,
      };

      const { data: prevRows } = await admin
        .from("reports")
        .select("doc, edited_at")
        .eq("schedule_id", schedule.id)
        .not("doc", "is", null)
        .order("created_at", { ascending: false })
        .limit(1);
      const doc = buildDoc(payload, prevRows?.[0]?.doc ?? null, schedule.name);

      const html = renderHtml(payload, schedule.name);
      const token = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().slice(0, 8);

      const { data: report, error: insertError } = await admin
        .from("reports")
        .insert({
          schedule_id: schedule.id,
          site_id: site.id,
          period_start: startStr,
          period_end: endStr,
          token,
          html,
          payload,
          doc,
          // The manual parts came from the previous report; keep its edit stamp.
          edited_at: prevRows?.[0]?.edited_at ?? null,
        })
        .select("id,token")
        .single();
      if (insertError) throw new Error(insertError.message);

      await admin.from("report_versions").insert({
        report_id: report.id,
        doc,
        note: "generated",
      });
      await admin.from("report_runs").insert({
        schedule_id: schedule.id,
        started_at: startedAt,
        finished_at: new Date().toISOString(),
        status: "success",
        report_id: report.id,
      });
      await admin.from("report_schedules")
        .update({ last_run_at: new Date().toISOString() })
        .eq("id", schedule.id);

      results.push({
        schedule: schedule.name,
        site: site.name,
        status: "success",
        link: `${APP_URL}/r/${report.token}`,
        period: `${startStr} → ${endStr}`,
        clicks: cur.clicks,
        clicks_prev: prev.clicks,
        sessions: totalSessions,
        whatsapp: eventTotals.get("whatsapp_click") ?? 0,
        purchases: eventTotals.get("purchase") ?? 0,
        forms: eventTotals.get("form_submit") ?? 0,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await admin.from("report_runs").insert({
        schedule_id: schedule.id,
        started_at: startedAt,
        finished_at: new Date().toISOString(),
        status: "failed",
        error: message.slice(0, 500),
      });
      results.push({ schedule: schedule.name, status: "failed", error: message.slice(0, 200) });
    }
  }

  return json(200, { ok: true, generated: results });
});
