import { readBodyWithLimit } from "@/lib/api/imageInput";
import { isSameOriginRequest } from "@/lib/api/rateLimit";
import { audit, identity, staffSession } from "@/lib/auth/admin";
import { IDLE_MS } from "@/lib/auth/staff";
import { requireServiceClient } from "@/lib/supabase/storage";

export async function POST(request: Request) {
  const denied = () => new Response(null, { status: 403 });
  if (!isSameOriginRequest(request)) return denied();
  const { user, sid, verified } = await identity();
  if (!user || !sid || !verified) return denied();
  const db = requireServiceClient();
  const action = (await readBodyWithLimit(request, 32))?.toString();
  if (action === "verify") {
    const { data, error } = await db.rpc("open_staff_session", {
      uid: user.id, sid, verified: new Date(verified).toISOString(),
      device_name: request.headers.get("user-agent")?.slice(0,120) ?? "Unknown",
    });
    if (error || !data) return denied();
  } else if (action === "touch") {
    const now = Date.now();
    const { data } = await db.from("staff_sessions").update({ last_seen: new Date(now).toISOString() })
      .eq("user_id",user.id).eq("id",sid).is("revoked_at",null).eq("verified_at",new Date(verified).toISOString())
      .gt("last_seen",new Date(now-IDLE_MS).toISOString()).select("id").maybeSingle();
    if (!data) return denied();
  } else if (action === "revoke" && (await staffSession())?.recent) {
    const { error } = await db.from("staff_sessions").update({ revoked_at: new Date().toISOString() })
      .eq("user_id",user.id).neq("id",sid).is("revoked_at",null);
    if (error) return denied();
    await audit(user.id, "Revoked other staff sessions");
  } else return denied();
  return new Response(null, { status: 204 });
}
