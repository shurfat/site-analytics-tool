import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/lib/supabase";

// biome-ignore lint: the RPC is added after the generated types
const db = supabase as any;

// Public report page: the link carries an unguessable token and the row must not
// be revoked. The HTML is the one the scheduled job stored, rendered in an
// isolated frame so it cannot reach the dashboard's session.
export function PublicReportPage() {
  const { token } = useParams<{ token: string }>();
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let alive = true;
    db
      .rpc("get_report", { p_token: token })
      .then(({ data, error: err }: { data: any; error: any }) => {
        if (!alive) return;
        if (err) return setError("Could not load this report.");
        const row = Array.isArray(data) ? data[0] : data;
        if (!row?.html) return setError("This report does not exist or its link was revoked.");
        setHtml(row.html as string);
      });
    return () => {
      alive = false;
    };
  }, [token]);

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <p className="text-sm text-muted-foreground">{error}</p>
      </div>
    );
  }

  if (!html) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <p className="text-sm text-muted-foreground">Loading…</p>
      </div>
    );
  }

  return (
    <iframe
      title="Report"
      srcDoc={html}
      sandbox=""
      className="h-screen w-full border-0"
    />
  );
}
