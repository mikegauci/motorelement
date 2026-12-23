import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { requireServiceClient } from "@/lib/supabase/storage";
import { isAdminUser } from "./roles";
import { ADMIN_PATH_HEADER, IDLE_MS, RECENT_MS, staffDestination, totpTime } from "./staff";

export const identity = cache(async () => {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user || !isAdminUser(user)) return { user, sid: null, verified: 0 };
  const { data } = await client.auth.getClaims();
  const claims = data?.claims;
  if (!claims || claims.sub !== user.id || !claims.session_id) return { user, sid: null, verified: 0 };
  return { user, sid: claims.session_id, verified: totpTime(claims) };
});

export const staffSession = cache(async () => {
  const { user, sid, verified } = await identity();
  if (!user || !sid || !verified) return null;
  const { data } = await requireServiceClient().from("staff_sessions").select("verified_at")
    .eq("user_id", user.id).eq("id", sid).is("revoked_at", null)
    .gt("last_seen", new Date(Date.now() - IDLE_MS).toISOString()).maybeSingle();
  if (!data || Date.parse(data.verified_at) !== verified) return null;
  return { user, sid, recent: Date.now() - verified < RECENT_MS };
});

export async function getSessionUser() {
  const { user } = await identity();
  if (isAdminUser(user)) return (await staffSession())?.user ?? null;
  return user?.email_confirmed_at ? user : null;
}

export async function requireAdmin(): Promise<User> {
  const { user } = await identity();
  if (!user) redirect("/login?next=/admin");
  if (!isAdminUser(user)) redirect("/");
  if (!await staffSession()) {
    const next = staffDestination((await headers()).get(ADMIN_PATH_HEADER));
    redirect("/auth/staff?next=" + encodeURIComponent(next));
  }
  return user;
}

export async function requireAdminApi(recent = false, reverify?: { request: Request; next: string }): Promise<
  { user: User; response?: never } | { user?: never; response: NextResponse }
> {
  const { user } = await identity();
  if (!user) return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const session = await staffSession();
  if (!session || (recent && !session.recent)) {
    if (reverify) {
      const url = new URL("/auth/staff", reverify.request.url);
      url.searchParams.set("next", reverify.next);
      return { response: NextResponse.redirect(url, 303) };
    }
    return { response: NextResponse.json({ error: "Verify your authenticator code again at /auth/staff." }, { status: 403 }) };
  }
  return { user };
}

export async function audit(actor: string, event: string, target?: string, success = true) {
  const { error } = await requireServiceClient().from("security_events").insert({ actor, event, target, success });
  if (error) console.error("[audit] event write failed", event, error.code);
}
