import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { getAllProducts } from "@/lib/supabase/queries/products";
import StudioWorkspace from "@/components/admin/studio/StudioWorkspace";
import { getAdminVariants } from "@/lib/supabase/queries/catalog";
import { buildProductOptions } from "@/lib/products/options";

export const dynamic = "force-dynamic";

export const metadata = { title: "Studio — Motor Element Admin" };

export default async function AdminStudioPage({
  searchParams,
}: {
  searchParams: { product?: string };
}) {
  await requireAdmin();
  const { data, error } = await getAllProducts();
  const products = (data ?? []).filter((product) => product.active);
  const selected =
    products.find((product) => product.slug === searchParams.product) ??
    products.find((product) => product.visibility === "internal") ??
    products[0];
  const { data: variants } = selected
    ? await getAdminVariants(selected.id)
    : { data: null };
  const options = selected ? buildProductOptions(selected, variants ?? []) : null;

  return (
    <div className="min-h-screen bg-void">
      <div className="mx-auto max-w-7xl px-6 pt-10">
        <h1 className="font-heading text-display text-white">STUDIO</h1>
        <p className="mt-2 font-body text-sm text-muted">
          Create illustrations, export print files and enter manual Etsy orders. No quotas, no Stripe.
        </p>
        {error && <p className="mt-4 font-body text-sm text-redline">{error}</p>}
        <nav className="mt-6 flex flex-wrap gap-2">
          {products.map((product) => {
            const active = product.id === selected?.id;
            return (
              <Link
                key={product.id}
                href={`/admin/studio?product=${encodeURIComponent(product.slug)}`}
                aria-current={active ? "page" : undefined}
                className={`border px-4 py-2 font-sub text-xs font-bold uppercase tracking-widest transition ${
                  active
                    ? "border-ignition bg-ignition/10 text-white"
                    : "border-border text-muted hover:border-white/40 hover:text-white"
                }`}
              >
                {product.name}
                {product.visibility !== "public" && (
                  <span className="ml-2 text-ignition">{product.visibility}</span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>
      {selected ? (
        <StudioWorkspace key={selected.id} product={selected} options={options} />
      ) : (
        <p className="mx-auto max-w-7xl px-6 py-12 text-sm text-muted">No active products.</p>
      )}
    </div>
  );
}
