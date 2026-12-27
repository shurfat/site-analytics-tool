// The report document: numbers (generated) plus the owner's own text (manual).
// Kept apart so a regeneration can refresh one without touching the other.

export interface ReportPayload {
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

export interface ReportBlock {
  id: string;
  kind: string;
  caption: string;
  hidden: boolean;
  source: "generated" | "manual";
}

export interface ReportSection {
  id: string;
  heading: string;
  body: string;
  after: string | null;
  source: "manual";
}

export interface ReportDoc {
  version: number;
  title: string;
  intro: string;
  site: string;
  domain: string;
  period: { start: string; end: string };
  blocks: ReportBlock[];
  sections: ReportSection[];
  data: ReportPayload;
}

export const EVENT_LABELS: Record<string, string> = {
  whatsapp_click: "ضغطات واتساب",
  call_click: "مكالمات",
  purchase: "عمليات شراء",
  form_submit: "نماذج أُرسلت",
  form_start: "بدأ يكتب في الفورم",
};

export const nf = (n: number) => (n ?? 0).toLocaleString("en-US");

export function deltaText(cur: number, prev: number): string {
  if (!prev) return cur ? "جديد" : "—";
  const d = ((cur - prev) / prev) * 100;
  return `${d >= 0 ? "+" : ""}${d.toFixed(1)}%`;
}

export function deltaUp(cur: number, prev: number): boolean {
  return cur >= prev;
}

/** A fresh block list, used when a doc has none (old reports). */
export function defaultBlocks(): ReportBlock[] {
  return [
    { id: "metrics", kind: "metrics", caption: "الملخص", hidden: false, source: "generated" },
    { id: "channels", kind: "channels", caption: "الجلسات حسب القناة", hidden: false, source: "generated" },
    { id: "events", kind: "events", caption: "الأحداث (واتساب، مكالمات، شراء، نماذج)", hidden: false, source: "generated" },
    { id: "queries", kind: "queries", caption: "أعلى الاستعلامات", hidden: false, source: "generated" },
    { id: "pages", kind: "pages", caption: "أعلى الصفحات", hidden: false, source: "generated" },
  ];
}

/** Build a document from a stored payload, carrying over any manual parts. */
export function docFromPayload(
  payload: ReportPayload,
  prev: ReportDoc | null,
  name: string,
): ReportDoc {
  const prevBlocks = new Map((prev?.blocks ?? []).map((b) => [b.id, b]));
  return {
    version: 1,
    title: prev?.title || `${payload.site} — ${name}`,
    intro: prev?.intro ?? "",
    site: payload.site,
    domain: payload.domain,
    period: { start: payload.period_start, end: payload.period_end },
    blocks: defaultBlocks().map((b) => ({
      ...b,
      caption: prevBlocks.get(b.id)?.caption ?? b.caption,
      hidden: prevBlocks.get(b.id)?.hidden ?? false,
    })),
    sections: (prev?.sections ?? []).map((s) => ({ ...s, source: "manual" as const })),
    data: payload,
  };
}
