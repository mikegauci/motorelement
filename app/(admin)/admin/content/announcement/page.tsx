import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { AnnouncementEditor } from "@/components/admin/content/AnnouncementEditor";
import { getAdminContent } from "@/lib/supabase/queries/content";

export const metadata = { title: "Announcement bar — Admin" };

export default async function AnnouncementPage() {
  const { data, error } = await getAdminContent("announcement");

  return (
    <AdminPage title="Announcement bar" description="A one-line message above the header on every page.">
      {error || !data ? (
        <AdminError message={error ?? "Could not load the announcement."} />
      ) : (
        <AnnouncementEditor initial={data.data} />
      )}
    </AdminPage>
  );
}
