import Link from "next/link";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { getAdminContentUpdatedAt } from "@/lib/supabase/queries/content";
import { POLICY_SLUGS, policyKey } from "@/lib/content/schemas";

export const metadata = { title: "Policies — Admin" };

const POLICY_LABELS = {
  shipping: "Shipping",
  returns: "Returns & refunds",
  privacy: "Privacy policy",
  terms: "Terms of service",
} as const;

export default async function PoliciesPage() {
  const { data, error } = await getAdminContentUpdatedAt();

  return (
    <AdminPage title="Policies" description="Shipping, returns, privacy and terms pages.">
      {error || !data ? (
        <AdminError message={error ?? "Could not load policies."} />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {POLICY_SLUGS.map((slug) => (
            <li key={slug}>
              <Link
                href={`/admin/content/policies/${slug}`}
                className="flex flex-col gap-1 border border-border bg-carbon/40 p-5 transition-colors hover:border-white/30"
              >
                <span className="font-sub text-sm font-bold uppercase tracking-widest text-white">
                  {POLICY_LABELS[slug]}
                </span>
                <span className="font-mono text-xs text-muted">/{slug}</span>
                {data[policyKey(slug)] && (
                  <span className="font-body text-xs text-muted">
                    Saved {new Date(data[policyKey(slug)]).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AdminPage>
  );
}
