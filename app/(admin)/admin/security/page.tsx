import { renderTime } from "@/lib/renderTime";
import { requireAdmin, staffSession } from "@/lib/auth/admin";
import { IDLE_MS } from "@/lib/auth/staff";
import { requireServiceClient } from "@/lib/supabase/storage";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { RevokeOthers } from "@/components/admin/SessionClock";

export default async function SecurityPage() {
  const user = await requireAdmin();
  const session = await staffSession();
  const db = requireServiceClient();
  const [sessions, events] = await Promise.all([
    db.from("staff_sessions").select("id,device,last_seen").eq("user_id", user.id)
      .is("revoked_at", null).gt("last_seen", new Date(renderTime()-IDLE_MS).toISOString()).order("last_seen", {ascending:false}),
    db.from("security_events").select("*").order("created_at", {ascending:false}).limit(100),
  ]);
  return <AdminPage title="Security" description="Authenticator required · Sessions end after 12 hours without activity"
    actions={<a className="rounded bg-ignition px-3 py-2" href="/auth/staff?next=/admin/security">Verify again</a>}>
    {sessions.error || events.error ? <AdminError message="Security records unavailable." /> :
      <div className="space-y-8 text-sm">
        <section>
          <div className="flex items-center justify-between gap-4"><h2 className="text-xl">Your active sessions</h2><RevokeOthers /></div>
          {sessions.data.map(row => <p key={row.id} className="my-3 break-words border-b border-white/10 py-3">
            {row.id === session?.sid && <strong>This browser · </strong>}{row.device} · {new Date(row.last_seen).toUTCString()}
          </p>)}
          <p>Login alerts {process.env.ADMIN_ALERT_EMAIL ? "enabled" : "off · Set ADMIN_ALERT_EMAIL to enable"}.</p>
        </section>
        <section className="overflow-auto"><h2 className="mb-3 text-xl">Latest 100 security events</h2>
          <table className="w-full whitespace-nowrap text-left">
            <thead><tr>{["Time (UTC)", "Staff ID", "Activity", "Target", "Result"].map(label => <th className="p-3" key={label}>{label}</th>)}</tr></thead>
            <tbody>{events.data.map(row => <tr key={row.id} className="border-t border-white/10">
              {[new Date(row.created_at).toISOString().slice(0,19).replace("T"," "), row.actor ?? "System", row.event, row.target ?? "—", row.success ? "OK" : "Failed"].map((value,index) => <td className="p-3" key={index}>{value}</td>)}
            </tr>)}</tbody>
          </table>
        </section>
      </div>}
  </AdminPage>;
}
