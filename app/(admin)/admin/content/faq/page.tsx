import Link from "next/link";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { FaqManager } from "@/components/admin/content/FaqManager";
import { buttonClass } from "@/components/admin/ui/classes";
import { getAdminFaqGroups } from "@/lib/supabase/queries/content";

export const metadata = { title: "FAQ — Admin" };

export default async function FaqContentPage() {
  const { data, error } = await getAdminFaqGroups();

  return (
    <AdminPage
      title="FAQ"
      description="One list feeds both /faq and the homepage. Changes publish immediately."
      actions={
        <Link href="/faq" target="_blank" className={buttonClass.secondary}>
          View FAQ page
        </Link>
      }
    >
      {error || !data ? <AdminError message={error ?? "Could not load FAQs."} /> : <FaqManager groups={data} />}
    </AdminPage>
  );
}
