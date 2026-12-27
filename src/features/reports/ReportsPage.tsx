import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";

// biome-ignore lint: tables added after the generated types
const db = supabase as any;

interface Schedule {
  id: string;
  name: string;
  site_id: string;
  period_days: number;
  frequency: string;
  day_of_week: number | null;
  hour_utc: number;
  active: boolean;
  last_run_at: string | null;
}

interface Report {
  id: string;
  site_id: string;
  period_start: string;
  period_end: string;
  token: string;
  created_at: string;
  revoked_at: string | null;
}

interface Run {
  id: string;
  schedule_id: string | null;
  started_at: string;
  status: string;
  error: string | null;
}

const DAYS = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function ReportsPage() {
  const data = useQuery({
    queryKey: ["reports-page"],
    queryFn: async () => {
      const [schedules, reports, runs, sites] = await Promise.all([
        db.from("report_schedules").select("*").order("created_at"),
        db.from("reports").select("id,site_id,period_start,period_end,token,created_at,revoked_at").order("created_at", { ascending: false }).limit(30),
        db.from("report_runs").select("id,schedule_id,started_at,status,error").order("started_at", { ascending: false }).limit(20),
        db.from("sites").select("id,name"),
      ]);
      for (const r of [schedules, reports, runs, sites]) if (r.error) throw r.error;
      return {
        schedules: (schedules.data ?? []) as Schedule[],
        reports: (reports.data ?? []) as Report[],
        runs: (runs.data ?? []) as Run[],
        sites: (sites.data ?? []) as { id: string; name: string }[],
      };
    },
  });

  const siteName = (id: string) => data.data?.sites.find((s) => s.id === id)?.name ?? "—";
  const link = (token: string) => `${window.location.origin}/r/${token}`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Reports</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Scheduled reports that build themselves and are stored with a link you
          can send. Nothing is emailed from here.
        </p>
      </div>

      {data.isError && <ErrorState description="Could not load reports." onRetry={() => void data.refetch()} />}
      {data.isLoading && <Skeleton className="h-48 w-full" />}

      {data.data && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Schedules</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2">Report</th>
                    <th className="px-2">Site</th>
                    <th className="px-2">Runs</th>
                    <th className="px-2">Period</th>
                    <th className="px-2">Last run</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.schedules.map((s) => (
                    <tr key={s.id} className="border-b border-border/60">
                      <td className="py-2 font-medium">{s.name}</td>
                      <td className="px-2">{siteName(s.site_id)}</td>
                      <td className="px-2">
                        {s.frequency === "weekly" ? `Weekly, ${DAYS[s.day_of_week ?? 1]}` : `Monthly, day ${s.day_of_week ?? "—"}`}
                      </td>
                      <td className="px-2 tabular-nums">{s.period_days} days</td>
                      <td className="px-2 text-xs text-muted-foreground">
                        {s.last_run_at ? new Date(s.last_run_at).toLocaleString("en-GB") : "never"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Generated reports</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2">Site</th>
                    <th className="px-2">Period</th>
                    <th className="px-2">Built</th>
                    <th className="px-2">Link</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.reports.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-4 text-sm text-muted-foreground">
                        No reports generated yet.
                      </td>
                    </tr>
                  )}
                  {data.data.reports.map((r) => (
                    <tr key={r.id} className="border-b border-border/60">
                      <td className="py-2">{siteName(r.site_id)}</td>
                      <td className="px-2 tabular-nums text-xs">{r.period_start} → {r.period_end}</td>
                      <td className="px-2 text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString("en-GB")}</td>
                      <td className="px-2">
                        {r.revoked_at ? (
                          <span className="text-xs text-muted-foreground">revoked</span>
                        ) : (
                          <a className="text-primary hover:underline" href={link(r.token)} target="_blank" rel="noreferrer">
                            open
                          </a>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Run history</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2">Started</th>
                    <th className="px-2">Status</th>
                    <th className="px-2">Error</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.runs.map((r) => (
                    <tr key={r.id} className="border-b border-border/60">
                      <td className="py-2 text-xs">{new Date(r.started_at).toLocaleString("en-GB")}</td>
                      <td className="px-2">
                        <span className={r.status === "success" ? "text-green-600" : "text-red-600"}>{r.status}</span>
                      </td>
                      <td className="px-2 text-xs text-muted-foreground">{r.error ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
