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
      <AdminNav email={user.email} />
      {children}
      <AdminToaster />
    </>
  );
}
