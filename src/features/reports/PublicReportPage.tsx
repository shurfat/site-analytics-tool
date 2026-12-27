import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/lib/supabase";
import { ReportView } from "./ReportView";
import { buildDocx } from "./docx";
import { docFromPayload, type ReportDoc, type ReportPayload } from "./reportDoc";

// biome-ignore lint: the RPC is added after the generated types
const db = supabase as any;

interface Loaded {
  doc: ReportDoc | null;
  html: string | null;
  siteName: string | null;
  editedAt: string | null;
}

/**
 * Public report page. Anyone with the token sees the read-only report.
 * A signed-in dashboard user also gets an edit mode; saving goes through the
 * edit-report function, which snapshots the previous version first.
 */
export function PublicReportPage() {
  const { token } = useParams<{ token: string }>();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [owner, setOwner] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ReportDoc | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) return;
    let alive = true;
    (async () => {
      const { data, error: err } = await db.rpc("get_report", { p_token: token });
      if (!alive) return;
      if (err) return setError("Could not load this report.");
      const row = Array.isArray(data) ? data[0] : data;
      if (!row) return setError("This report does not exist or its link was revoked.");
      setLoaded({
        doc: (row.doc as ReportDoc) ?? null,
        html: (row.html as string) ?? null,
        siteName: (row.site_name as string) ?? null,
        editedAt: (row.edited_at as string) ?? null,
      });

      // Owner check: only a signed-in user can edit, and only over their own row.
      const { data: sess } = await supabase.auth.getSession();
      if (!sess?.session) return;
      const res = await supabase.functions.invoke("edit-report", {
        body: { token },
      });
      if (!alive) return;
      if (!res.error) {
        const payload = res.data?.report?.payload as ReportPayload | undefined;
        const stored = res.data?.report?.doc as ReportDoc | null;
        setOwner(true);
        if (!stored && payload) {
          // Reports generated before documents existed get one built on the spot.
          setLoaded((prev) =>
            prev
              ? {
                  ...prev,
                  doc: docFromPayload(payload, null, res.data?.report?.site_name ?? "تقرير"),
                }
              : prev,
          );
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [token]);

  const doc = loaded?.doc ?? null;

  const startEdit = useCallback(() => {
    if (!doc) return;
    setDraft(structuredClone(doc));
    setEditing(true);
    setSaved(null);
  }, [doc]);

  const save = useCallback(async () => {
    if (!draft || !token) return;
    setSaving(true);
    setError(null);
    const res = await supabase.functions.invoke("edit-report", {
      body: { token, doc: draft },
    });
    setSaving(false);
    if (res.error) {
      setError("الحفظ فشل. جرّب تاني.");
      return;
    }
    setLoaded((prev) => (prev ? { ...prev, doc: draft, editedAt: res.data?.edited_at ?? null } : prev));
    setEditing(false);
    setSaved(res.data?.edited_at ?? new Date().toISOString());
  }, [draft, token]);

  const download = useCallback(async () => {
    if (!doc) return;
    setBusy(true);
    try {
      const blob = await buildDocx(editing && draft ? draft : doc);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const name = (editing && draft ? draft : doc).title.replace(/[\\/:*?"<>|]/g, "-");
      a.href = url;
      a.download = `${name}.docx`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setBusy(false);
    }
  }, [doc, draft, editing]);

  const shown = useMemo(() => (editing && draft ? draft : doc), [editing, draft, doc]);

  if (error && !shown) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <p className="text-sm text-muted-foreground">{error}</p>
      </div>
    );
  }

  if (!loaded) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <p className="text-sm text-muted-foreground">Loading…</p>
      </div>
    );
  }

  // Reports from before the document model keep their stored HTML.
  if (!shown) {
    if (!loaded.html) {
      return (
        <div className="flex min-h-screen items-center justify-center p-6">
          <p className="text-sm text-muted-foreground">This report has no content.</p>
        </div>
      );
    }
    return <iframe title="Report" srcDoc={loaded.html} className="h-screen w-full border-0" />;
  }

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      <div className="mx-auto max-w-3xl px-4 py-6">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {owner && !editing && (
            <button
              type="button"
              onClick={startEdit}
              className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted"
            >
              تعديل التقرير
            </button>
          )}
          {editing && (
            <>
              <button
                type="button"
                onClick={save}
                disabled={saving}
                className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground disabled:opacity-60"
              >
                {saving ? "بيحفظ…" : "حفظ"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditing(false);
                  setDraft(null);
                }}
                className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted"
              >
                إلغاء
              </button>
            </>
          )}
          <button
            type="button"
            onClick={download}
            disabled={busy}
            className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-60"
          >
            {busy ? "بيجهّز…" : "تحميل Word"}
          </button>
          {owner && !editing && (
            <span className="text-xs text-muted-foreground">
              {loaded.editedAt ? "فيه تعديلات محفوظة" : "لسه زي ما اتولد"}
            </span>
          )}
          {saved && <span className="text-xs text-green-600">اتحفظ ✓</span>}
        </div>

        {editing && (
          <p className="mb-3 rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
            اللي بتكتبه هنا بيفضل زي ما هو لما التقرير يتولد تاني؛ الأرقام بس هي اللي بتتحدث.
          </p>
        )}

        {error && <p className="mb-3 text-xs text-destructive">{error}</p>}

        <ReportView doc={shown} editing={editing} onChange={setDraft} />

        {loaded.editedAt && !editing && (
          <p className="mt-4 text-center text-[11px] text-muted-foreground">
            آخر تعديل: {new Date(loaded.editedAt).toLocaleString("ar-EG")}
          </p>
        )}
      </div>
    </div>
  );
}
