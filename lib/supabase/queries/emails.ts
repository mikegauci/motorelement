import { createClient } from "@/lib/supabase/server";
import type { ListParams, ListResult } from "@/lib/admin/list";
import type { QueryResult } from "./types";

export const MARKETING_FLOWS = [
  "checkout_recovery",
  "saved_design",
  "first_order_reminder",
  "review_request",
  "win_back",
  "referral_invite",
] as const;

export type MarketingFlow = (typeof MARKETING_FLOWS)[number];
export type EmailType = MarketingFlow | "popup_code";

export const EMAIL_TYPES: readonly EmailType[] = ["popup_code", ...MARKETING_FLOWS];

export const EMAIL_TYPE_LABELS: Record<EmailType, string> = {
  popup_code: "10% popup code",
  first_order_reminder: "Popup code reminder",
  checkout_recovery: "Abandoned checkout",
  saved_design: "Saved design",
  review_request: "Review request",
  win_back: "Win-back",
  referral_invite: "Refer a friend",
};

export const EMAIL_STATUSES = ["scheduled", "sending", "sent", "skipped", "failed", "cancelled"] as const;
export type EmailStatus = (typeof EMAIL_STATUSES)[number];

export const EMAIL_SORTABLE = ["created_at"] as const;

export type EmailFilter = "type" | "status";

export interface EmailLogRow {
  id: string;
  type: EmailType;
  step: number | null;
  email: string;
  status: EmailStatus;
  sendAfter: string | null;
  sentAt: string | null;
  createdAt: string;
  promotionCode: string | null;
  error: string | null;
  skipReason: string | null;
  resendId: string | null;
  orderId: string | null;
}

type StatusCounts = Record<"scheduled" | "sent" | "failed" | "stopped", number>;
type EmailStats = Record<EmailType, StatusCounts>;

const POPUP_TO_STATUS: Record<string, EmailStatus> = {
  pending: "sending",
  sent: "sent",
  failed: "failed",
  ineligible: "skipped",
};

const STATUS_TO_POPUP: Partial<Record<EmailStatus, string>> = {
  sending: "pending",
  sent: "sent",
  failed: "failed",
  skipped: "ineligible",
};

const MARKETING_COLUMNS =
  "id, flow, step, email, status, send_after, sent_at, created_at, promotion_code, error, skip_reason, resend_id, order_id";
const POPUP_COLUMNS = "id, email, status, promotion_code, error, resend_email_id, created_at, updated_at";

interface MarketingRecord {
  id: string;
  flow: string;
  step: number;
  email: string;
  status: string;
  send_after: string;
  sent_at: string | null;
  created_at: string;
  promotion_code: string | null;
  error: string | null;
  skip_reason: string | null;
  resend_id: string | null;
  order_id: string | null;
}

interface PopupRecord {
  id: string;
  email: string;
  status: string;
  promotion_code: string | null;
  error: string | null;
  resend_email_id: string | null;
  created_at: string;
  updated_at: string;
}

function fromMarketing(row: MarketingRecord): EmailLogRow {
  return {
    id: row.id,
    type: row.flow as EmailType,
    step: row.step,
    email: row.email,
    status: row.status as EmailStatus,
    sendAfter: row.send_after,
    sentAt: row.sent_at,
    createdAt: row.created_at,
    promotionCode: row.promotion_code,
    error: row.error,
    skipReason: row.skip_reason,
    resendId: row.resend_id,
    orderId: row.order_id,
  };
}

function fromPopup(row: PopupRecord): EmailLogRow {
  const status = POPUP_TO_STATUS[row.status] ?? "skipped";
  return {
    id: row.id,
    type: "popup_code",
    step: null,
    email: row.email,
    status,
    sendAfter: null,
    sentAt: status === "sent" ? row.updated_at : null,
    createdAt: row.created_at,
    promotionCode: row.promotion_code,
    error: row.error,
    skipReason: row.status === "ineligible" ? "Existing customer" : null,
    resendId: row.resend_email_id,
    orderId: null,
  };
}

function searchTerm(q: string) {
  return q.replace(/[,()"\\%*]/g, " ").trim();
}

interface LogQuery {
  type?: string;
  status?: string;
  q?: string;
  email?: string;
  ascending: boolean;
  limit: number;
}

async function fetchLog({ type, status, q, email, ascending, limit }: LogQuery) {
  const supabase = await createClient();
  const term = q ? searchTerm(q) : "";
  const wantMarketing = !type || type !== "popup_code";
  const popupStatus = status ? STATUS_TO_POPUP[status as EmailStatus] : undefined;
  const wantPopup = (!type || type === "popup_code") && (!status || Boolean(popupStatus));

  const marketing = wantMarketing
    ? (() => {
        let query = supabase
          .from("marketing_emails")
          .select(MARKETING_COLUMNS, { count: "exact" })
          .order("created_at", { ascending })
          .limit(limit);
        if (type) query = query.eq("flow", type);
        if (status) query = query.eq("status", status);
        if (email) query = query.eq("email", email);
        if (term) query = query.ilike("email", `%${term}%`);
        return query;
      })()
    : null;

  const popup = wantPopup
    ? (() => {
        let query = supabase
          .from("first_order_signups")
          .select(POPUP_COLUMNS, { count: "exact" })
          .order("created_at", { ascending })
          .limit(limit);
        if (popupStatus) query = query.eq("status", popupStatus);
        if (email) query = query.eq("email", email);
        if (term) query = query.ilike("email", `%${term}%`);
        return query;
      })()
    : null;

  const [marketingResult, popupResult] = await Promise.all([marketing, popup]);
  const failed = [marketingResult, popupResult].find((result) => result?.error);
  if (failed?.error) return { rows: null, total: 0, error: failed.error.message };

  const rows = [
    ...((marketingResult?.data ?? []) as MarketingRecord[]).map(fromMarketing),
    ...((popupResult?.data ?? []) as PopupRecord[]).map(fromPopup),
  ].sort((a, b) => (ascending ? 1 : -1) * a.createdAt.localeCompare(b.createdAt));

  return {
    rows,
    total: (marketingResult?.count ?? 0) + (popupResult?.count ?? 0),
    error: null,
  };
}

export async function listEmailLog(
  params: ListParams<EmailFilter>
): Promise<QueryResult<ListResult<EmailLogRow>>> {
  const result = await fetchLog({
    type: params.filters.type,
    status: params.filters.status,
    q: params.q,
    ascending: params.sort.ascending,
    limit: params.to + 1,
  });
  if (result.error || !result.rows) return { data: null, error: result.error };
  return { data: { rows: result.rows.slice(params.from, params.to + 1), total: result.total }, error: null };
}

export async function getEmailLogByAddress(
  email: string,
  limit = 20
): Promise<QueryResult<EmailLogRow[]>> {
  const result = await fetchLog({ email: email.trim().toLowerCase(), ascending: false, limit });
  if (result.error || !result.rows) return { data: null, error: result.error };
  return { data: result.rows.slice(0, limit), error: null };
}

export async function getEmailStats(): Promise<QueryResult<EmailStats>> {
  const supabase = await createClient();
  const buckets: Array<[keyof StatusCounts, string[]]> = [
    ["scheduled", ["scheduled", "sending"]],
    ["sent", ["sent"]],
    ["failed", ["failed"]],
    ["stopped", ["skipped", "cancelled"]],
  ];
  const popupBuckets: Array<[keyof StatusCounts, string[]]> = [
    ["scheduled", ["pending"]],
    ["sent", ["sent"]],
    ["failed", ["failed"]],
    ["stopped", ["ineligible"]],
  ];

  const jobs = [
    ...MARKETING_FLOWS.flatMap((flow) =>
      buckets.map(([bucket, statuses]) => ({
        type: flow as EmailType,
        bucket,
        query: supabase
          .from("marketing_emails")
          .select("id", { count: "exact", head: true })
          .eq("flow", flow)
          .in("status", statuses),
      }))
    ),
    ...popupBuckets.map(([bucket, statuses]) => ({
      type: "popup_code" as EmailType,
      bucket,
      query: supabase
        .from("first_order_signups")
        .select("id", { count: "exact", head: true })
        .in("status", statuses),
    })),
  ];

  const results = await Promise.all(jobs.map((job) => job.query));
  const failed = results.find((result) => result.error);
  if (failed?.error) return { data: null, error: failed.error.message };

  const stats = Object.fromEntries(
    EMAIL_TYPES.map((type) => [type, { scheduled: 0, sent: 0, failed: 0, stopped: 0 }])
  ) as EmailStats;
  jobs.forEach((job, index) => {
    stats[job.type][job.bucket] = results[index].count ?? 0;
  });
  return { data: stats, error: null };
}
