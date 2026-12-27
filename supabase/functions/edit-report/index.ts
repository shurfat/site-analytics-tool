// Owner-side edit of a stored report. The public link stays read-only; only a
// signed-in dashboard user can save, and every save snapshots the previous
// document into report_versions so a regeneration cannot lose a manual version.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

const esc = (t: unknown) =>
  String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const EVENT_LABELS: Record<string, string> = {
  whatsapp_click: "ضغطات واتساب",
  call_click: "مكالمات",
  purchase: "عمليات شراء",
  form_submit: "نماذج أُرسلت",
  form_start: "بدأ يكتب في الفورم",
};

const nf = (n: number) => Number(n ?? 0).toLocaleString("en-US");

function delta(cur: number, prev: number) {
  if (!prev) return cur ? "جديد" : "—";
  const d = ((cur - prev) / prev) * 100;
  return `${d >= 0 ? "+" : ""}${d.toFixed(1)}%`;
}

function pageLabel(u: unknown): string {
  const path = String(u ?? "").replace(/^https?:\/\/[^/]+/, "") || "/";
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

function table(head: string[], rows: string[][]) {
  return `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${
    rows.length
      ? rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")
      : `<tr><td colspan="${head.length}" class="muted">مفيش بيانات في الفترة دي.</td></tr>`
  }</tbody></table>`;
}

/** Standalone RTL HTML for the stored document (same content as the app page). */
// deno-lint-ignore no-explicit-any
function renderDoc(doc: any): string {
  const d = doc.data ?? {};
  const g = d.gsc ?? {};
  const p = d.gsc_prev ?? {};
  // deno-lint-ignore no-explicit-any
  const sectionsAfter = (id: string | null) => (doc.sections ?? []).filter((s: any) => (s.after ?? null) === id);
  // deno-lint-ignore no-explicit-any
  const sectionHtml = (s: any) =>
    `<section class="card"><div class="badge">بقلمك</div>${s.heading ? `<h2>${esc(s.heading)}</h2>` : ""}${
      s.body ? `<p class="body">${esc(s.body)}</p>` : ""
    }</section>`;

  // deno-lint-ignore no-explicit-any
  const body = (doc.blocks ?? []).filter((b: any) => !b.hidden).map((b: any) => {
    let inner = "";
    if (b.kind === "metrics") {
      inner = `<div class="metrics">
        <div><span>نقرات من جوجل</span><b>${nf(g.clicks)}</b><i>${esc(delta(g.clicks, p.clicks))}</i></div>
        <div><span>ظهور</span><b>${nf(g.impressions)}</b><i>${esc(delta(g.impressions, p.impressions))}</i></div>
        <div><span>جلسات الموقع</span><b>${nf(d.total_sessions)}</b><i>CTR ${((g.ctr ?? 0) * 100).toFixed(1)}% · ترتيب ${(g.position ?? 0).toFixed(1)}</i></div>
      </div>`;
    } else if (b.kind === "channels") {
      inner = table(
        ["القناة", "جلسات", "النسبة", "مقابل الفترة السابقة"],
        // deno-lint-ignore no-explicit-any
        (d.channels ?? []).map((c: any) => [
          esc(c.channel),
          nf(c.sessions),
          `${Number(c.share ?? 0).toFixed(1)}%`,
          esc(delta(c.sessions, c.prev)),
        ]),
      );
    } else if (b.kind === "events") {
      inner = table(
        ["الحدث", "العدد"],
        // deno-lint-ignore no-explicit-any
        (d.events ?? []).map((e: any) => [esc(EVENT_LABELS[e.name] ?? e.name), nf(e.count)]),
      );
    } else if (b.kind === "queries") {
      inner = table(
        ["الاستعلام", "ظهور", "نقرات"],
        // deno-lint-ignore no-explicit-any
        (d.queries ?? []).map((q: any) => [esc(q.query), nf(q.impressions), nf(q.clicks)]),
      );
    } else if (b.kind === "pages") {
      inner = table(
        ["الصفحة", "ظهور", "نقرات"],
        // deno-lint-ignore no-explicit-any
        (d.pages ?? []).map((x: any) => [
          esc(pageLabel(x.page)),
          nf(x.impressions),
          nf(x.clicks),
        ]),
      );
    }
    return `<section class="card"><div class="head"><h2>${esc(b.caption)}</h2><span class="badge gen">من الداتا</span></div>${inner}</section>${
      sectionsAfter(b.id).map(sectionHtml).join("")
    }`;
  }).join("");

  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(doc.title)}</title>
<style>
  :root{color-scheme:light}
  *{box-sizing:border-box}
  body{margin:0;padding:24px 16px;background:#f7f7f8;color:#111;
    font-family:system-ui,-apple-system,"Segoe UI",Tahoma,Arial,sans-serif;line-height:1.7}
  .wrap{max-width:860px;margin:0 auto;display:flex;flex-direction:column;gap:14px}
  .card{background:#fff;border:1px solid #e6e6e9;border-radius:12px;padding:18px 20px}
  h1{margin:0;font-size:22px}
  .meta{margin:4px 0 0;font-size:12px;color:#6b7280}
  h2{margin:0 0 10px;font-size:15px}
  .head{display:flex;align-items:center;gap:8px;justify-content:space-between;margin-bottom:10px}
  .head h2{margin:0}
  .badge{display:inline-block;font-size:10px;border-radius:4px;padding:1px 6px;background:#f1f1f3;color:#6b7280;font-weight:400}
  .badge.gen{background:#f1f1f3}
  section.card .badge{background:#fef3c7;color:#92400e}
  .body{white-space:pre-wrap;margin:0;font-size:14px}
  p.intro{white-space:pre-wrap;margin:12px 0 0;font-size:14px}
  .metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
  .metrics div{background:#f7f7f8;border-radius:8px;padding:10px}
  .metrics span{display:block;font-size:11px;color:#6b7280}
  .metrics b{display:block;font-size:19px;font-variant-numeric:tabular-nums}
  .metrics i{font-size:11px;color:#6b7280;font-style:normal}
  table{width:100%;border-collapse:collapse;font-size:13px}
  th{text-align:right;font-weight:600;font-size:11px;color:#6b7280;border-bottom:1px solid #e6e6e9;padding:6px 4px}
  td{border-bottom:1px solid #f0f0f2;padding:6px 4px;font-variant-numeric:tabular-nums}
  td:first-child,th:first-child{text-align:right}
  td:not(:first-child),th:not(:first-child){text-align:left}
  .muted{color:#6b7280}
  .src{font-size:11px;color:#6b7280}
  @media(max-width:600px){.metrics{grid-template-columns:1fr}}
</style></head><body><div class="wrap">
<section class="card"><h1>${esc(doc.title)}</h1>
<p class="meta">من ${esc(doc.period?.start)} إلى ${esc(doc.period?.end)} · ${esc(doc.domain)}</p>
${doc.intro ? `<p class="intro">${esc(doc.intro)}</p>` : ""}</section>
${body}
${sectionsAfter(null).map(sectionHtml).join("")}
<p class="src">المصدر: Google Search Console وGoogle Analytics 4 للفترة ${esc(doc.period?.start)} – ${esc(doc.period?.end)}، ومقارنتها بالفترة اللي قبلها بنفس الطول.</p>
</div></body></html>`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const auth = req.headers.get("Authorization") ?? "";
  const userClient = createClient(url, anon, {
    global: { headers: { Authorization: auth } },
  });
  const { data: userData } = await userClient.auth.getUser();
  const user = userData?.user;
  if (!user) return json({ error: "unauthorized" }, 401);

  let body: { token?: string; doc?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "bad json" }, 400);
  }
  const token = (body.token ?? "").trim();
  if (!token) return json({ error: "token" }, 400);

  const { data: rows } = await admin
    .from("reports")
    .select("id, token, doc, payload, html, created_at, site_id, schedule_id, edited_at")
    .eq("token", token)
    .limit(1);
  const row = rows?.[0];
  if (!row) return json({ error: "not found" }, 404);

  const { data: siteRow } = await admin
    .from("sites")
    .select("name")
    .eq("id", row.site_id)
    .limit(1);

  // Read-only status call: lets the page decide whether to offer edit mode.
  if (!body.doc) {
    return json({
      owner: true,
      report: {
        doc: row.doc,
        payload: row.payload,
        site_name: siteRow?.[0]?.name ?? "",
        created_at: row.created_at,
        edited_at: row.edited_at,
      },
    });
  }

  const doc = body.doc as Record<string, unknown>;
  if (!doc || typeof doc !== "object" || !Array.isArray((doc as { blocks?: unknown }).blocks)) {
    return json({ error: "invalid doc" }, 400);
  }

  // Snapshot the previous state before overwriting, then trim old versions.
  if (row.doc) {
    await admin.from("report_versions").insert({ report_id: row.id, doc: row.doc, note: "before-edit" });
    const { data: old } = await admin
      .from("report_versions")
      .select("id")
      .eq("report_id", row.id)
      .order("created_at", { ascending: false })
      .range(20, 100);
    if (old?.length) {
      await admin.from("report_versions").delete().in("id", old.map((o: { id: string }) => o.id));
    }
  }

  const html = renderDoc(doc);
  const { error: upErr } = await admin
    .from("reports")
    .update({ doc, html, edited_at: new Date().toISOString() })
    .eq("id", row.id);
  if (upErr) return json({ error: upErr.message }, 500);

  return json({ ok: true, edited_at: new Date().toISOString() });
});
