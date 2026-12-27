import {
  AlignmentType,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { EVENT_LABELS, deltaText, nf, type ReportDoc } from "./reportDoc";

// Word export of the report as it stands, including the owner's edits. Built
// from the same document the page renders, so the two cannot drift apart.

const RTL = { bidirectional: true } as const;

function p(text: string, opts: { bold?: boolean; size?: number } = {}) {
  return new Paragraph({
    ...RTL,
    alignment: AlignmentType.RIGHT,
    spacing: { after: 80 },
    children: [
      new TextRun({
        text,
        bold: opts.bold,
        size: opts.size ?? 22,
        rightToLeft: true,
      }),
    ],
  });
}

function decodePath(u: string): string {
  const path = String(u ?? "").replace(/^https?:\/\/[^/]+/, "") || "/";
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

function heading(text: string) {
  return new Paragraph({
    ...RTL,
    heading: HeadingLevel.HEADING_2,
    alignment: AlignmentType.RIGHT,
    spacing: { before: 240, after: 80 },
    children: [new TextRun({ text, bold: true, size: 26, rightToLeft: true, color: "111111" })],
  });
}

function table(head: string[], rows: string[][]) {
  const cell = (text: string, bold = false) =>
    new TableCell({
      children: [p(text, { bold })],
      width: { size: 100 / head.length, type: WidthType.PERCENTAGE },
    });
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({ children: head.map((h) => cell(h, true)) }),
      ...rows.map((r) => new TableRow({ children: r.map((c) => cell(c)) })),
    ],
  });
}

export async function buildDocx(doc: ReportDoc): Promise<Blob> {
  const d = doc.data;
  const children: (Paragraph | Table)[] = [
    new Paragraph({
      ...RTL,
      heading: HeadingLevel.HEADING_1,
      alignment: AlignmentType.RIGHT,
      children: [
        new TextRun({ text: doc.title, bold: true, size: 34, rightToLeft: true, color: "111111" }),
      ],
    }),
    p(`من ${doc.period.start} إلى ${doc.period.end} · ${doc.domain}`, { size: 18 }),
  ];

  if (doc.intro) children.push(p(doc.intro));

  const sectionAfter = (id: string | null) =>
    doc.sections.filter((s) => (s.after ?? null) === id);

  const addSections = (id: string | null) => {
    for (const s of sectionAfter(id)) {
      if (s.heading) children.push(heading(s.heading));
      if (s.body) children.push(p(s.body));
    }
  };

  for (const b of doc.blocks.filter((x) => !x.hidden)) {
    children.push(heading(b.caption));
    if (b.kind === "metrics") {
      children.push(
        p(`نقرات من جوجل: ${nf(d.gsc.clicks)} (\u200E${deltaText(d.gsc.clicks, d.gsc_prev.clicks)})`),
        p(`ظهور: ${nf(d.gsc.impressions)} (\u200E${deltaText(d.gsc.impressions, d.gsc_prev.impressions)})`),
        p(`جلسات الموقع: ${nf(d.total_sessions)} · CTR ${(d.gsc.ctr * 100).toFixed(1)}% · ترتيب ${d.gsc.position.toFixed(1)}`),
      );
    } else if (b.kind === "channels") {
      children.push(
        table(
          ["القناة", "جلسات", "النسبة", "مقابل الفترة السابقة"],
          d.channels.map((c) => [
            c.channel,
            nf(c.sessions),
            `${c.share.toFixed(1)}%`,
            `\u200E${deltaText(c.sessions, c.prev)}`,
          ]),
        ),
      );
    } else if (b.kind === "events") {
      children.push(
        table(
          ["الحدث", "العدد"],
          d.events.map((e) => [EVENT_LABELS[e.name] ?? e.name, nf(e.count)]),
        ),
      );
    } else if (b.kind === "queries") {
      children.push(
        table(
          ["الاستعلام", "ظهور", "نقرات"],
          d.queries.map((q) => [q.query, nf(q.impressions), nf(q.clicks)]),
        ),
      );
    } else if (b.kind === "pages") {
      children.push(
        table(
          ["الصفحة", "ظهور", "نقرات"],
          d.pages.map((x) => [
            decodePath(x.page),
            nf(x.impressions),
            nf(x.clicks),
          ]),
        ),
      );
    }
    addSections(b.id);
  }
  addSections(null);

  children.push(
    p(
      `المصدر: Google Search Console وGoogle Analytics 4 للفترة ${doc.period.start} – ${doc.period.end}، ومقارنتها بالفترة اللي قبلها بنفس الطول.`,
      { size: 16 },
    ),
  );

  const document = new Document({
    styles: { default: { document: { run: { font: "Arial", rightToLeft: true } } } },
    sections: [{ properties: {}, children }],
  });
  return Packer.toBlob(document);
}
