export type Role = "super_admin" | "scraper_operator" | "sdr" | "delivery";

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: "Super Admin",
  scraper_operator: "Scraper Operator",
  sdr: "SDR",
  delivery: "Delivery",
};

export type Me = {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  role_label: string;
  permissions: string[];
  tenant: { id: string; name: string };
  has_totp: boolean;
  passkey_count: number;
  session: { id: string; method: string; expires_at: string; step_up_fresh_until: string | null };
};

export type User = {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  role_label: string;
  status: "invited" | "active" | "disabled";
  has_totp: boolean;
  last_login_at: string | null;
  created_at: string;
  invite_expires_at: string | null;
};

export type Challenge<T> = { challenge_id: string; options: T };

export type Passkey = { id: string; name: string; created_at: string; last_used_at: string | null };

export type SessionRow = {
  id: string;
  method: string;
  ip: string | null;
  user_agent: string | null;
  created_at: string;
  last_seen_at: string;
  current: boolean;
};

export type Severity = "critical" | "high" | "medium" | "low";
export type RunStatus = "queued" | "running" | "completed" | "failed";

export type AuditSummary = {
  id: string;
  kind: "teaser" | "deep";
  url: string;
  final_url: string | null;
  niche: string | null;
  status: RunStatus;
  score: number | null;
  flaw_counts: Partial<Record<Severity, number>>;
  created_at: string;
  run_at: string | null;
};

export type Flaw = {
  rule_id: string;
  severity: Severity;
  category: string;
  title: string;
  detail: string;
  evidence?: Record<string, unknown>;
};

export type DeviceMetrics = {
  lcp_ms?: number | null;
  cls?: number | null;
  load_ms?: number | null;
  scroll_width?: number;
  client_width?: number;
  tap_targets?: number;
  small_tap_targets?: number;
  broken_images?: string[];
  console_errors?: number;
};

export type AuditDetail = AuditSummary & {
  progress: { step: string; status: "pending" | "running" | "done" }[];
  flaws: Flaw[];
  stack: { name: string; category: string; version?: string | null }[];
  metrics: {
    status?: number;
    ttfb_ms?: number;
    title?: string;
    redirect_chain?: { url: string; status: number; ms: number }[];
    tls?: { ok: boolean; protocol?: string; expires_at?: string; days_left?: number; error?: string };
    robots_txt?: boolean;
    sitemap_xml?: boolean;
    mobile?: DeviceMetrics;
    desktop?: DeviceMetrics;
  };
  pages: { url: string; status: number | null; ms: number | null }[];
  rule_version: string | null;
  error: string | null;
  evidence: {
    id: string;
    type: "screenshot_mobile" | "screenshot_desktop";
    sha256: string;
    meta: { width?: number; height?: number };
    captured_at: string;
    url: string;
  }[];
};

export type Worker = {
  id: string;
  hostname: string;
  pid: number;
  started_at: string;
  last_heartbeat_at: string;
  online: boolean;
  current_job_id: string | null;
  jobs_done: number;
};

export type JobStatus = "queued" | "running" | "completed" | "failed" | "paused" | "cancelled";

export type WorkersView = {
  workers: Worker[];
  queue: { counts: Partial<Record<JobStatus, number>>; oldest_queued_seconds: number | null };
};

export type Job = {
  id: string;
  type: string;
  status: JobStatus;
  attempts: number;
  max_attempts: number;
  payload: Record<string, unknown>;
  worker_id: string | null;
  run_at: string;
  started_at: string | null;
  finished_at: string | null;
  last_error: string | null;
  created_at: string;
};

export type InquiryStatus = "new" | "contacted" | "qualified" | "closed" | "spam";

export type Inquiry = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  niche: string | null;
  url: string | null;
  notes: string | null;
  source: string;
  utm: Record<string, string>;
  consent: boolean;
  status: InquiryStatus;
  assigned_to: string | null;
  assignee_name: string | null;
  audit_id: string | null;
  created_at: string;
  first_response_at: string | null;
  sla: { target_minutes: number; minutes: number | null; responded: boolean; breached: boolean };
};

export type Suppression = { id: string; identifier_hint: string; scope: string; reason: string; created_at: string };

export type ConsentEntry = {
  id: string;
  subject: string;
  purpose: string;
  status: "granted" | "denied" | "withdrawn";
  source: string;
  ts: string;
};

export type LogEntry = {
  seq: number;
  ts: string;
  actor: string | null;
  actor_user_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  ip: string | null;
  diff: Record<string, unknown> | null;
  hash: string;
  prev_hash: string | null;
};

export type ChainCheck = { intact: boolean; entries: number; head_hash: string | null; first_broken_seq: number | null };

export type Summary = {
  inquiries: { new: number; last_7_days: number; sla_breached: number; sla_minutes: number };
  audits: { last_7_days: number; teaser_runs: number; teaser_unlocked: number; average_score: number | null };
  jobs: { queued: number; running: number; failed: number; workers_online: number };
  team: { active: number };
  trend: { day: string; inquiries: number; audits: number }[];
  activity: { seq: number; ts: string; actor: string | null; action: string; entity_type: string | null }[];
};
