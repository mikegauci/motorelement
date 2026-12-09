import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { ReviewsManager } from "@/components/admin/content/ReviewsManager";
import { getAdminReviews } from "@/lib/supabase/queries/content";

export const metadata = { title: "Reviews — Admin" };

export default async function ReviewsContentPage() {
  const { data, error } = await getAdminReviews();

  return (
    <AdminPage title="Reviews" description="Published reviews scroll on the homepage in this order.">
      {error || !data ? <AdminError message={error ?? "Could not load reviews."} /> : <ReviewsManager reviews={data} />}
    </AdminPage>
  );
}
