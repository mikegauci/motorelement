import Link from "next/link";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { AboutEditor } from "@/components/admin/content/AboutEditor";
import { buttonClass } from "@/components/admin/ui/classes";
import { getAdminContent } from "@/lib/supabase/queries/content";

export const metadata = { title: "About content — Admin" };

export default async function AboutContentPage() {
  const { data, error } = await getAdminContent("about");

  return (
    <AdminPage
      title="About page"
      description="Images stay as they are; the final call to action is edited on the Homepage tab."
      actions={
        <Link href="/about" target="_blank" className={buttonClass.secondary}>
          View page
        </Link>
      }
    >
      {error || !data ? <AdminError message={error ?? "Could not load About content."} /> : <AboutEditor initial={data.data} />}
    </AdminPage>
  );
}
