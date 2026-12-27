import doc from "./report-doc.json";

const D = doc as any;
const saved = { at: null as string | null };

export const supabase = {
  auth: { getSession: async () => ({ data: { session: { access_token: "stub" } } }) },
  rpc: async () => ({
    data: [{ doc: D, html: "", created_at: "2026-12-27T10:58:20Z", edited_at: saved.at }],
    error: null,
  }),
  functions: {
    invoke: async (_name: string, opts: { body?: { doc?: unknown } }) => {
      if (opts?.body?.doc) {
        saved.at = new Date().toISOString();
        return { data: { ok: true, edited_at: saved.at }, error: null };
      }
      return { data: { owner: true, report: { doc: D, payload: null, site_name: "Scope Agency" } }, error: null };
    },
  },
};
