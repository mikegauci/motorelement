import { RecordNavigation } from "@/components/admin/ui/RecordNavigation";
import { SessionClock } from "@/components/admin/SessionClock";
import "./admin.css";
import { requireAdmin } from "@/lib/auth/admin";
import { AdminNav } from "@/components/admin/AdminNav";
import { AdminToaster } from "@/components/admin/ui/AdminToaster";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireAdmin();

  return (
    <>
      <AdminNav email={user.email}><RecordNavigation>{children}</RecordNavigation></AdminNav>
      <SessionClock />
      <AdminToaster />
    </>
  );
}
