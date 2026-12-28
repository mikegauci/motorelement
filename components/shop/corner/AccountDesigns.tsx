import Link from "next/link";
import { ownerAccount, type DesignEarnings, type OwnerAccount } from "@/lib/customersCorner/earnings";
import { OWNER_SHARE_PERCENT } from "@/lib/customersCorner/fees";
import { ownerDesigns, type OwnerDesign } from "@/lib/customersCorner/ownerDesigns";
import { LISTING_TYPE_LABELS } from "@/lib/customersCorner/path";
import { listedTeePrice } from "@/lib/customersCorner/products";
import { cornerAccess } from "@/lib/customersCorner/settings";
import { captureServerError } from "@/lib/observability/server";
import { formatCents } from "@/lib/shop/upsells";
import { DesignLink } from "./DesignLink";
import { OwnerEarnings } from "./OwnerEarnings";
import { ListOwnDesign, TakeDownOwnDesign } from "./OwnDesignControls";
import { StaffNote } from "./StaffNote";

const STATES: Record<OwnerDesign["state"], string> = {
  none: "Not listed",
  live: "Live",
  waiting: "Paid. It goes live once we've finished with it.",
  taken_down: "Taken down. Contact us to list it again.",
  not_listed: "Not listed. Contact us if you have a question.",
};

function salesText({ sold, pending, ready, earned }: DesignEarnings) {
  return [
    `${sold} sold`,
    `${formatCents(earned)} earned`,
    ...(pending > 0 ? [`${formatCents(pending)} pending`] : []),
    ...(ready > 0 ? [`${formatCents(ready)} ready`] : []),
  ].join(" · ");
}

function DesignRow({
  design,
  teePrice,
  sales,
  link,
}: {
  design: OwnerDesign;
  teePrice: number | null;
  sales?: DesignEarnings;
  link?: string;
}) {
  return (
    <li className="py-5">
      <div className="flex gap-4">
        {design.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={design.image}
            alt=""
            width={80}
            height={80}
            loading="lazy"
            className="h-20 w-20 shrink-0 border border-border bg-carbon object-cover"
          />
        ) : (
          <span className="h-20 w-20 shrink-0 border border-border bg-carbon" />
        )}
        <div className="min-w-0 flex-1 font-body text-sm">
          <p className="break-words text-base text-white">{design.name}</p>
          <p className="mt-1 text-muted">
            {STATES[design.state]}
            {design.state === "live" && `: ${design.listedTypes.map((type) => LISTING_TYPE_LABELS[type]).join(", ")}`}
          </p>
          {sales && <p className="mt-1 text-white">{salesText(sales)}</p>}
          <div className="mt-1 flex flex-wrap gap-x-5 text-muted">
            {design.path && (
              <Link href={design.path} className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-white">
                Open page
              </Link>
            )}
            {design.state === "live" && design.listingId && <TakeDownOwnDesign listingId={design.listingId} name={design.name} />}
          </div>
        </div>
      </div>
      {link && <DesignLink url={link} name={design.name} />}
      {design.openTypes.length > 0 && (
        <ListOwnDesign
          itemId={design.itemId}
          name={design.name}
          openTypes={design.openTypes}
          paid={design.paid}
          suggested={design.state === "none" ? design.suggested : null}
          teePrice={teePrice}
        />
      )}
    </li>
  );
}

const NO_ACCOUNT: OwnerAccount = { proven: true, earnings: null, links: new Map(), sales: new Map() };

async function report(error: unknown) {
  await captureServerError(error, "customers_corner", { step: "account" });
}

export async function AccountDesigns({ email, justPaid }: { email: string; justPaid: boolean }) {
  const access = await cornerAccess();
  const [designs, teePrice, account] = await Promise.all([
    access === "closed"
      ? []
      : ownerDesigns(email).catch(async (error) => {
          await report(error);
          return [];
        }),
    access === "closed" ? null : listedTeePrice().catch(() => null),
    ownerAccount().catch(async (error) => {
      await report(error);
      return NO_ACCOUNT;
    }),
  ]);
  const earnings = access === "closed" && !account.earnings?.hasSales ? null : account.earnings;
  if (designs.length === 0 && !earnings) return null;
  const listed = designs.some(({ listingId }) => listingId);

  return (
    <section id="corner" aria-labelledby="corner-title" className="mt-8 scroll-mt-24 border border-border bg-obsidian p-6">
      {access === "staff" && <StaffNote>Customers don&apos;t see this until the shop is on.</StaffNote>}
      <h2 id="corner-title" className="font-heading text-2xl text-white">
        YOUR DESIGNS IN CUSTOMER&apos;S CORNER
      </h2>
      {access !== "closed" && (
        <p className="mt-3 font-body text-sm text-muted">
          List a design once, and earn {OWNER_SHARE_PERCENT}% each time someone buys it.
        </p>
      )}
      {justPaid && (
        <p role="status" className="mt-4 border border-border bg-carbon px-4 py-3 font-body text-sm text-white">
          Thanks, we&apos;ve got your payment. Your design usually goes live within a few minutes, and we&apos;ll email you when it does.
        </p>
      )}
      {earnings && <OwnerEarnings earnings={earnings} />}
      {!account.proven && listed && (
        <p className="mt-4 font-body text-sm text-muted">
          To see your earnings and links, sign out and sign in again with the link we email you.
        </p>
      )}
      <ul className="mt-2 divide-y divide-border">
        {designs.map((design) => (
          <DesignRow
            key={design.itemId}
            design={design}
            teePrice={teePrice}
            sales={design.listingId ? account.sales.get(design.listingId) : undefined}
            link={design.listingId ? account.links.get(design.listingId) : undefined}
          />
        ))}
      </ul>
    </section>
  );
}
