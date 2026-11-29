import { supabase } from "@/lib/supabase";

// Read-only queries for the organic-traffic report and problem-pages views.
// Row Level Security (admin + aal2) applies exactly like every other table.
// biome-ignore lint: untyped tables added after the generated types
const db = supabase as any;

async function fetchAll<T>(
  table: string,
  build: (q: any) => any,
  select = "*",
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(db.from(table).select(select)).range(
      from,
      from + 999,
    );
    if (error) throw error;
    out.push(...(data as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export interface OrganicDay {
  site_id: string;
  metric_date: string;
  sessions: number;
  total_users: number;
  engaged_sessions: number;
  key_events: number;
  transactions: number;
  revenue: number;
}
export interface OrganicEvent {
  site_id: string;
  metric_date: string;
  event_name: string;
  event_count: number;
}
export interface OrganicLanding {
  site_id: string;
  metric_date: string;
  landing_page: string;
  sessions: number;
  engaged_sessions: number;
  key_events: number;
  transactions: number;
  revenue: number;
}
export interface ConversionConfig {
  site_id: string;
  event_name: string;
  label: string | null;
  kind: string;
}
export interface ProblemRow {
  site_id: string;
  url: string;
  source: "onpage" | "indexing";
  code: string;
  severity: "high" | "medium" | "low" | "ok";
  detail: string | null;
}

export const getOrganicDaily = (since: string) =>
  fetchAll<OrganicDay>("organic_daily", (q) =>
    q.gte("metric_date", since).order("metric_date"),
  );
export const getOrganicEvents = (since: string) =>
  fetchAll<OrganicEvent>("organic_event_daily", (q) =>
    q.gte("metric_date", since).order("metric_date"),
  );
export const getOrganicLanding = (since: string) =>
  fetchAll<OrganicLanding>("organic_landing_daily", (q) =>
    q.gte("metric_date", since).order("metric_date"),
  );
export const getConversionConfig = () =>
  fetchAll<ConversionConfig>("site_conversion_config", (q) => q);
export const getProblemPages = () =>
  fetchAll<ProblemRow>("problem_pages_v", (q) => q.neq("severity", "ok"));
export async function getCrawlProgress() {
  const rows = await fetchAll<{ site_id: string; crawled_at: string | null }>(
    "onpage_pages",
    (q) => q,
    "site_id,crawled_at",
  );
  return rows;
}

export interface LeadUsers {
  site_id: string;
  range_days: number;
  period: "cur" | "prev";
  organic_users: number;
  lead_users: number;
  whatsapp_users: number;
  form_users: number;
  call_users: number;
}
export const getLeadUsers = () =>
  fetchAll<LeadUsers>("organic_lead_users", (q) => q);

export interface AiReferralRow {
  site_id: string;
  metric_date: string;
  source: string;
  landing_page: string;
  sessions: number;
  engaged_sessions: number;
  key_events: number;
}
export const getAiReferrals = (since: string) =>
  fetchAll<AiReferralRow>("ai_referral_daily", (q) => q.gte("metric_date", since));
export interface AiReadiness {
  site_id: string;
  checked_at: string;
  robots_found: boolean;
  bots: Record<string, string>;
  llms_txt: boolean;
  sitemap_in_robots: boolean;
  bot_fetch: Record<string, number>;
  pages_checked: number;
  pages_schema: number;
  pages_rich: number;
}
export const getAiReadiness = () => fetchAll<AiReadiness>("ai_readiness", (q) => q);

export interface TechCheck {
  site_id: string;
  checked_at: string;
  data: {
    http_to_https: boolean;
    alt_host_ok: boolean | null;
    alt_host_detail: string;
    ttfb_ms: number;
    compression: string;
    not_found_status: number;
    robots_status: number;
    sitemap_in_robots: boolean;
    sitemap_status: number;
    sitemap_entries: number;
    security_headers: string[];
    cache: string;
    server: string;
  };
}
export const getTechChecks = () => fetchAll<TechCheck>("tech_checks", (q) => q);
export interface LabSpeed {
  site_id: string;
  measured_at: string;
  data: {
    error?: string;
    perf?: number;
    seo?: number;
    a11y?: number;
    bp?: number;
    lcp_ms?: number;
    cls?: number;
    tbt_ms?: number;
    fcp_ms?: number;
    weight_kb?: number;
    requests?: number;
    opps?: { id: string; title: string; ms: number; kb: number }[];
  };
}
export const getLabSpeed = () => fetchAll<LabSpeed>("lab_speed", (q) => q);
export interface UxDevice {
  site_id: string;
  channel: "organic" | "all";
  device: string;
  range_days: number;
  sessions: number;
  engaged_sessions: number;
  users: number;
  avg_duration: number;
  key_events: number;
}
export const getUxDevice = () => fetchAll<UxDevice>("ux_device", (q) => q);
export interface TechCrawlRow {
  site_id: string;
  url: string;
  status_code: number | null;
  redirected: boolean | null;
  canonical: string | null;
  noindex: boolean | null;
  has_schema: boolean | null;
  has_viewport: boolean | null;
  word_count: number | null;
  img_total: number | null;
  img_no_alt: number | null;
  crawled_at: string | null;
}
export const getTechCrawl = () =>
  fetchAll<TechCrawlRow>(
    "onpage_pages",
    (q) => q.not("crawled_at", "is", null),
    "site_id,url,status_code,redirected,canonical,noindex,has_schema,has_viewport,word_count,img_total,img_no_alt,crawled_at",
  );
