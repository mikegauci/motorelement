import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { PolicyEditor } from "@/components/admin/content/PolicyEditor";
import { buttonClass } from "@/components/admin/ui/classes";
import { getAdminContent } from "@/lib/supabase/queries/content";
import { POLICY_SLUGS, policyKey, type PolicySlug } from "@/lib/content/schemas";

export const metadata = { title: "Edit policy — Admin" };

export default async function PolicyEditPage({ params }: { params: { slug: string } }) {
  if (!(POLICY_SLUGS as readonly string[]).includes(params.slug)) notFound();
  const slug = params.slug as PolicySlug;
  const { data, error } = await getAdminContent(policyKey(slug));

  return (
    <AdminPage
      title={data?.data.title ?? "Policy"}
      description={
        <Link href="/admin/content/policies" className="underline underline-offset-4 hover:text-white">
          ← All policies
        </Link>
      }
      actions={
        <Link href={`/${slug}`} target="_blank" className={buttonClass.secondary}>
          View page
        </Link>
      }
    >
      {error || !data ? <AdminError message={error ?? "Could not load this policy."} /> : <PolicyEditor slug={slug} initial={data.data} />}
    </AdminPage>
  );
}
