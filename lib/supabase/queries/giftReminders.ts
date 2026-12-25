import { requireServiceClient } from "@/lib/supabase/storage";

const DAY_MS = 24 * 60 * 60 * 1000;

export async function getReminderStats() {
  const supabase = requireServiceClient();
  const since = new Date(Date.now() - 30 * DAY_MS).toISOString();
  const head = { count: "exact", head: true } as const;
  const results = await Promise.all([
    supabase.from("gift_reminder_subscribers").select("id", head),
    supabase.from("gift_reminder_dates").select("id", head).not("confirmed_at", "is", null),
    supabase.from("gift_reminder_dates").select("id", head).is("confirmed_at", null),
    supabase.from("gift_reminder_emails").select("id", head).eq("status", "sent").gte("sent_at", since),
    supabase.from("gift_reminder_emails").select("id", head).eq("status", "failed").gte("updated_at", since),
  ]);
  const error = results.find((result) => result.error)?.error;
  if (error) return { data: null, error: error.message };
  const [people, confirmed, waiting, sent, failed] = results.map((result) => result.count ?? 0);
  return { data: { people, confirmed, waiting, sent, failed }, error: null };
}
