import { createClient } from "@/lib/supabase/server";
import type { QueryResult } from "./types";

export interface FirstOrderSignup {
  id: string;
  email: string;
  status: string;
  promotionCode: string | null;
  expiresAt: string | null;
  error: string | null;
  createdAt: string;
}

interface FirstOrderSignupStats {
  recent: FirstOrderSignup[];
  counts: Record<"sent" | "failed" | "ineligible" | "pending", number>;
}

const RECENT_LIMIT = 15;

export async function getFirstOrderSignupStats(): Promise<QueryResult<FirstOrderSignupStats>> {
  const supabase = await createClient();
  const [recent, ...counts] = await Promise.all([
    supabase
      .from("first_order_signups")
      .select("id, email, status, promotion_code, expires_at, error, created_at")
      .order("created_at", { ascending: false })
      .limit(RECENT_LIMIT),
    ...(["sent", "failed", "ineligible", "pending"] as const).map((status) =>
      supabase.from("first_order_signups").select("id", { count: "exact", head: true }).eq("status", status)
    ),
  ]);

  const failed = [recent, ...counts].find((result) => result.error);
  if (failed?.error) return { data: null, error: failed.error.message };

  return {
    data: {
      recent: (recent.data ?? []).map((row) => ({
        id: row.id,
        email: row.email,
        status: row.status,
        promotionCode: row.promotion_code,
        expiresAt: row.expires_at,
        error: row.error,
        createdAt: row.created_at,
      })),
      counts: {
        sent: counts[0].count ?? 0,
        failed: counts[1].count ?? 0,
        ineligible: counts[2].count ?? 0,
        pending: counts[3].count ?? 0,
      },
    },
    error: null,
  };
}
