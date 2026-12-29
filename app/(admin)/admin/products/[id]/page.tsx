import { renderTime } from "@/lib/renderTime";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { requireAdmin } from "@/lib/auth/admin";
import { isUuid } from "@/lib/admin/list";
import { getProductForAdmin } from "@/lib/supabase/queries/products";
import {
  getAdminImages,
  getAdminPrintAreas,
  getAdminVariants,
} from "@/lib/supabase/queries/catalog";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { buttonClass } from "@/components/admin/ui/classes";
import { ProductActiveToggle } from "@/components/admin/products/ProductActiveToggle";
import { ProductDetailsForm } from "@/components/admin/products/ProductDetailsForm";
import { ProductSyncButton } from "@/components/admin/products/ProductSyncButton";
import { VariantsEditor } from "@/components/admin/products/VariantsEditor";
import { ProductImagesEditor } from "@/components/admin/products/ProductImagesEditor";
import { PrintAreasEditor } from "@/components/admin/products/PrintAreasEditor";
import { DropForm } from "@/components/admin/products/DropForm";
import { getAdminDrop, getDropStock } from "@/lib/supabase/queries/drops";
import { dropPhase } from "@/lib/drops/phase";
import type { DropPhase } from "@/types/drop";

const PHASE_LABELS: Record<DropPhase, string> = {
  upcoming: "Upcoming",
  live: "Live",
  ended: "Ended",
  sold_out: "Sold out",
};

function formatUtc(iso: string) {
  return `${new Date(iso).toLocaleString("en-GB", {
    timeZone: "UTC",
    dateStyle: "medium",
    timeStyle: "short",
  })} UTC`;
}

export const dynamic = "force-dynamic";

function Section({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="border-t border-border pt-8">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-heading text-2xl uppercase text-white">{title}</h2>
          {description && (
            <p className="mt-1 max-w-2xl font-body text-sm text-muted">{description}</p>
          )}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export default async function AdminProductEditorPage({
  params: pendingParams,
}: {
  params: Promise<{ id: string }>;
}) {
  const params = await pendingParams;
  await requireAdmin();
  if (!isUuid(params.id)) notFound();
  const { data: product } = await getProductForAdmin(params.id);
  if (!product) notFound();

  const [variants, images, printAreas, dropResult] = await Promise.all([
    getAdminVariants(product.id),
    getAdminImages(product.id),
    getAdminPrintAreas(product.id),
    getAdminDrop(product.id),
  ]);
  const drop = dropResult.data;
  const [reserved, paid] = drop
    ? await Promise.all([
        getDropStock([drop]),
        getDropStock([drop], { includePending: false }),
      ])
    : [null, null];
  const reservedUnits = reserved?.data?.get(product.id)?.taken ?? 0;
  const paidUnits = paid?.data?.get(product.id)?.taken ?? 0;
  const phase = drop
    ? dropPhase(
        drop,
        renderTime(),
        drop.stockCap === null ? null : Math.max(0, drop.stockCap - reservedUnits)
      )
    : null;
  const colors = Array.from(
    new Set((variants.data ?? []).map((variant) => variant.color).filter(Boolean))
  ) as string[];

  return (
    <AdminPage
      title={product.name}
      description={
        <span className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={product.active ? "success" : "neutral"}>
            {product.active ? "Active" : "Inactive"}
          </StatusBadge>
          <StatusBadge tone={product.visibility === "public" ? "info" : "neutral"}>
            {product.visibility}
          </StatusBadge>
          {phase && (
            <StatusBadge tone={phase === "live" ? "success" : phase === "upcoming" ? "info" : "neutral"}>
              Drop · {PHASE_LABELS[phase]}
            </StatusBadge>
          )}
          <span className="font-mono text-xs">Printify {product.printifyBlueprintId}</span>
        </span>
      }
      actions={
        <>
          <Link href="/admin/products" className={buttonClass.secondary}>
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Products
          </Link>
          {product.active && product.visibility === "public" && (
            <Link
              href={`/product/${product.slug}`}
              target="_blank"
              className={buttonClass.secondary}
            >
              View
              <ExternalLink className="h-4 w-4" aria-hidden />
            </Link>
          )}
          <ProductActiveToggle product={product} />
        </>
      }
    >
      <div className="flex flex-col gap-10">
        <Section title="Details">
          <ProductDetailsForm product={product} />
        </Section>

        {drop ? (
          <Section
            title="Limited drop"
            description="Checkout is refused outside this window and once the cap is reached. Units in open checkouts are held for 35 minutes. Activate the product and set it Public to show it on the homepage."
          >
            <dl className="mb-6 grid gap-3 sm:grid-cols-4" data-testid="drop-stats">
              {[
                ["Window", `${formatUtc(drop.availableFrom)} → ${formatUtc(drop.availableUntil)}`],
                ["Paid units", String(paidUnits)],
                ["Paid + held", String(reservedUnits)],
                [
                  "Left",
                  drop.stockCap === null
                    ? "Unlimited"
                    : `${Math.max(0, drop.stockCap - reservedUnits)} of ${drop.stockCap}`,
                ],
              ].map(([label, value]) => (
                <div key={label} className="border border-border bg-carbon p-3">
                  <dt className="font-sub text-[10px] font-bold uppercase tracking-widest text-muted">
                    {label}
                  </dt>
                  <dd className="mt-1 font-body text-sm text-white">{value}</dd>
                </div>
              ))}
            </dl>
            {drop.sourceProductId && (
              <p className="mb-4 font-body text-xs text-muted">
                Copied from{" "}
                <Link href={`/admin/products/${drop.sourceProductId}`} className="text-white underline">
                  the base product
                </Link>
                . Variants, prices and print areas are this drop&apos;s own.
              </p>
            )}
            <DropForm mode="edit" productId={product.id} drop={drop} />
          </Section>
        ) : (
          <Section
            title="Create limited drop"
            description="Copies this product's variants, prices, print areas and images into a new hidden, inactive product with its own page, time window, optional stock cap and a locked background."
          >
            <DropForm mode="create" sourceId={product.id} sourceName={product.name} />
          </Section>
        )}

        <Section
          title="Variants & pricing"
          description="Retail price is what checkout charges. Cost and availability come from Printify and are refreshed by Sync; prices and enabled flags are never overwritten."
          actions={
            <ProductSyncButton
              productId={product.id}
              syncedLabel={
                product.printifySyncedAt
                  ? `${new Date(product.printifySyncedAt).toLocaleString("en-GB", {
                      timeZone: "UTC",
                      dateStyle: "medium",
                      timeStyle: "short",
                    })} UTC`
                  : null
              }
            />
          }
        >
          {variants.error ? (
            <AdminError message={variants.error} />
          ) : (
            <VariantsEditor
              key={(variants.data ?? [])
                .map((v) => `${v.id}:${v.price}:${v.enabled}:${v.available}:${v.printifyRemoved}`)
                .join("|")}
              productId={product.id}
              variants={variants.data ?? []}
            />
          )}
        </Section>

        <Section
          title="Images"
          description="Gallery images on the product page, in this order. The first image is also used for social previews. JPG, PNG or WebP up to 10 MB."
        >
          {images.error ? (
            <AdminError message={images.error} />
          ) : (
            <ProductImagesEditor
              productId={product.id}
              images={images.data ?? []}
              thumbnailUrl={product.thumbnailUrl}
            />
          )}
        </Section>

        <Section
          title="Print areas"
          description="Where Printify places the artwork, as fractions of the print area (0.5 / 0.5 is centred). A color-specific row overrides the any-color row. Sides without a row use Printify's default placement."
        >
          {printAreas.error ? (
            <AdminError message={printAreas.error} />
          ) : (
            <PrintAreasEditor
              productId={product.id}
              placements={printAreas.data ?? []}
              colors={colors}
            />
          )}
        </Section>
      </div>
    </AdminPage>
  );
}
