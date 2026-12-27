import { Fragment } from "react";
import {
  EVENT_LABELS,
  deltaText,
  deltaUp,
  nf,
  type ReportDoc,
  type ReportSection,
} from "./reportDoc";

interface Props {
  doc: ReportDoc;
  editing?: boolean;
  onChange?: (next: ReportDoc) => void;
}

const CARD = "rounded-xl border border-border bg-card p-4 sm:p-5";
const H = "text-sm font-semibold";
const TH = "border-b border-border py-2 text-left text-xs text-muted-foreground";
const TD = "border-b border-border/60 py-1.5";
const BADGE_GEN =
  "rounded bg-muted px-1.5 py-0.5 text-[10px] font-normal text-muted-foreground";
const BADGE_MAN =
  "rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-normal text-amber-800 dark:bg-amber-900/40 dark:text-amber-300";

function Table({
  head,
  rows,
}: {
  head: string[];
  rows: (string | number | JSX.Element)[][];
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={h} className={`${TH} ${i === 0 ? "" : "px-2 text-right"}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri}>
              {r.map((c, ci) => (
                <td
                  key={ci}
                  className={`${TD} ${ci === 0 ? "" : "px-2 text-right tabular-nums"}`}
                >
                  {c}
                </td>
              ))}
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={head.length} className="py-3 text-sm text-muted-foreground">
                مفيش بيانات في الفترة دي.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function pageLabel(u: string): string {
  const path = String(u ?? "").replace(/^https?:\/\/[^/]+/, "") || "/";
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

function BlockBody({ doc, kind }: { doc: ReportDoc; kind: string }) {
  const d = doc.data;
  if (kind === "metrics") {
    const g = d.gsc;
    const p = d.gsc_prev;
    const item = (label: string, value: string, sub: string, up?: boolean) => (
      <div className="rounded-lg bg-muted/50 p-3">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="text-lg font-semibold tabular-nums">{value}</div>
        <div className={`text-xs ${up === undefined ? "text-muted-foreground" : up ? "text-green-600" : "text-red-600"}`}>
          <span dir="ltr">{sub}</span>
        </div>
      </div>
    );
    return (
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {item("نقرات من جوجل", nf(g.clicks), deltaText(g.clicks, p.clicks), deltaUp(g.clicks, p.clicks))}
        {item("ظهور", nf(g.impressions), deltaText(g.impressions, p.impressions), deltaUp(g.impressions, p.impressions))}
        {item("جلسات الموقع", nf(d.total_sessions), `CTR ${(g.ctr * 100).toFixed(1)}% · ترتيب ${g.position.toFixed(1)}`)}
      </div>
    );
  }
  if (kind === "channels") {
    return (
      <Table
        head={["القناة", "جلسات", "النسبة", "مقابل الفترة السابقة"]}
        rows={d.channels.map((c) => [
          c.channel,
          nf(c.sessions),
          `${c.share.toFixed(1)}%`,
          <span className="inline-flex items-center gap-1">
            <span>{deltaUp(c.sessions, c.prev) ? "▲" : "▼"}</span>
            <span dir="ltr">{deltaText(c.sessions, c.prev)}</span>
          </span>,
        ])}
      />
    );
  }
  if (kind === "events") {
    return (
      <Table
        head={["الحدث", "العدد"]}
        rows={d.events.map((e) => [EVENT_LABELS[e.name] ?? e.name, nf(e.count)])}
      />
    );
  }
  if (kind === "queries") {
    return (
      <Table
        head={["الاستعلام", "ظهور", "نقرات"]}
        rows={d.queries.map((q) => [q.query, nf(q.impressions), nf(q.clicks)])}
      />
    );
  }
  if (kind === "pages") {
    return (
      <Table
        head={["الصفحة", "ظهور", "نقرات"]}
        rows={d.pages.map((x) => [
          <span dir="ltr" className="text-xs">
            {pageLabel(x.page).slice(0, 60)}
          </span>,
          nf(x.impressions),
          nf(x.clicks),
        ])}
      />
    );
  }
  return null;
}

export function ReportView({ doc, editing = false, onChange }: Props) {
  const update = (patch: Partial<ReportDoc>) => onChange?.({ ...doc, ...patch });
  const updateBlock = (id: string, patch: Partial<ReportDoc["blocks"][number]>) =>
    update({ blocks: doc.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)) });
  const updateSection = (id: string, patch: Partial<ReportSection>) =>
    update({ sections: doc.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)) });

  const input =
    "w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm";
  const visible = doc.blocks.filter((b) => !b.hidden);

  const sectionFor = (afterId: string | null) =>
    doc.sections.filter((s) => (s.after ?? null) === afterId);

  const renderSection = (s: ReportSection) => (
    <div key={s.id} className={CARD}>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className={BADGE_MAN}>بقلمك</span>
        {editing && (
          <button
            type="button"
            className="text-xs text-muted-foreground hover:text-destructive"
            onClick={() => update({ sections: doc.sections.filter((x) => x.id !== s.id) })}
          >
            حذف
          </button>
        )}
      </div>
      {editing ? (
        <div className="space-y-2">
          <input
            className={input}
            value={s.heading}
            onChange={(e) => updateSection(s.id, { heading: e.target.value })}
            placeholder="العنوان"
          />
          <textarea
            className={`${input} min-h-24`}
            value={s.body}
            onChange={(e) => updateSection(s.id, { body: e.target.value })}
            placeholder="اكتب هنا"
          />
        </div>
      ) : (
        <>
          {s.heading && <h3 className={H}>{s.heading}</h3>}
          {s.body && (
            <p className="mt-1 whitespace-pre-wrap text-sm leading-6">{s.body}</p>
          )}
        </>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className={CARD}>
        {editing ? (
          <div className="space-y-2">
            <input
              className={`${input} text-lg font-semibold`}
              value={doc.title}
              onChange={(e) => update({ title: e.target.value })}
            />
            <textarea
              className={`${input} min-h-20`}
              value={doc.intro}
              onChange={(e) => update({ intro: e.target.value })}
              placeholder="مقدمة أو ملخص بالكلام بتاعك"
            />
          </div>
        ) : (
          <>
            <h1 className="text-xl font-semibold">{doc.title}</h1>
            <p className="mt-1 text-xs text-muted-foreground">
              من {doc.period.start} إلى {doc.period.end} · {doc.domain}
            </p>
            {doc.intro && (
              <p className="mt-3 whitespace-pre-wrap text-sm leading-6">{doc.intro}</p>
            )}
          </>
        )}
      </div>

      {visible.map((b) => (
        <Fragment key={b.id}>
          <div className={CARD}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {editing ? (
                  <input
                    className={`${input} min-w-0 flex-1`}
                    value={b.caption}
                    onChange={(e) => updateBlock(b.id, { caption: e.target.value })}
                  />
                ) : (
                  <h2 className={H}>{b.caption}</h2>
                )}
                <span className={BADGE_GEN}>من الداتا</span>
              </div>
              {editing && (
                <button
                  type="button"
                  className="text-xs text-muted-foreground hover:text-foreground"
                  onClick={() => updateBlock(b.id, { hidden: true })}
                >
                  إخفاء البلوك
                </button>
              )}
            </div>
            <BlockBody doc={doc} kind={b.kind} />
          </div>
          {sectionFor(b.id).map(renderSection)}
        </Fragment>
      ))}

      {doc.blocks
        .filter((b) => b.hidden)
        .map((b) => (
          <div key={b.id} className="flex items-center justify-between rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
            <span>بلوك مخفي: {b.caption}</span>
            {editing && (
              <button
                type="button"
                className="text-primary hover:underline"
                onClick={() => updateBlock(b.id, { hidden: false })}
              >
                رجّعه
              </button>
            )}
          </div>
        ))}

      {sectionFor(null).map(renderSection)}

      {editing && (
        <button
          type="button"
          className="w-full rounded-xl border border-dashed border-border py-3 text-sm text-muted-foreground hover:border-primary hover:text-primary"
          onClick={() =>
            update({
              sections: [
                ...doc.sections,
                {
                  id: `s${Date.now()}`,
                  heading: "قسم جديد",
                  body: "",
                  after: null,
                  source: "manual",
                },
              ],
            })
          }
        >
          + أضف قسم بقلمك في آخر التقرير
        </button>
      )}
    </div>
  );
}
