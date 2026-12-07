import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, LegalSection, ToConfirm } from "@/components/shop/legal/LegalPage";
import { LEGAL_LAST_UPDATED, SUPPORT_EMAIL } from "@/lib/shop/siteInfo";

export const metadata: Metadata = {
  title: "Returns & Refunds — Motor Element",
  description:
    "Our returns and refunds policy for custom, made-to-order Motor Element apparel and merch.",
};

export default function ReturnsPage() {
  return (
    <LegalPage
      eyebrow="SUPPORT"
      title="RETURNS & REFUNDS"
      updated={LEGAL_LAST_UPDATED}
      intro={
        <p>
          Every item is printed to order with your own design, so we
          can&apos;t take back items just because you changed your mind. If
          something is wrong with your order, we&apos;ll put it right.
        </p>
      }
    >
      <LegalSection title="When we reprint or refund">
        <p>We&apos;ll send a free replacement or a refund if:</p>
        <ul>
          <li>the print is faulty: misprinted, smudged, cracked or misplaced;</li>
          <li>the item is defective or arrived damaged;</li>
          <li>you received a different product, color or size from what you ordered; or</li>
          <li>
            your parcel was lost in transit.{" "}
            <ToConfirm>confirm lost parcels are covered</ToConfirm>
          </li>
        </ul>
        <p>
          Report the problem within{" "}
          <ToConfirm>claim window, e.g. 30 days of delivery</ToConfirm>,
          with your order number and a photo of the issue.
        </p>
      </LegalSection>

      <LegalSection title="What we can't refund">
        <ul>
          <li>
            <strong>Wrong size or variant ordered.</strong> Please check the
            size guide before ordering. If this happens, contact us and
            we&apos;ll help with a replacement at a reduced price.{" "}
            <ToConfirm>replacement pricing for wrong-size orders</ToConfirm>
          </li>
          <li>
            <strong>Change of mind</strong> on a custom item once it has gone
            into production.
          </li>
          <li>
            <strong>Low contrast you approved.</strong> A dark car on a dark
            garment can be hard to see. The live mockup shows how your design
            will look; if you go ahead with a low-contrast combination, that
            isn&apos;t a print fault.
          </li>
          <li>
            <strong>Incorrect address.</strong> If you gave an incomplete or
            wrong shipping address, re-shipping is at your cost (see{" "}
            <Link href="/shipping">shipping</Link>).
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Designer illustrations">
        <p>
          If you choose a designer illustration, our team creates your
          artwork by hand before production.{" "}
          <ToConfirm>
            whether customers approve a preview before printing, how many
            revisions are included, and when a designer order can still be
            refunded
          </ToConfirm>
        </p>
      </LegalSection>

      <LegalSection title="Cancelling an order">
        <p>
          Ordered the wrong thing? Email{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> as soon as
          possible. If your order hasn&apos;t gone into production yet, we can
          change or cancel it.
        </p>
      </LegalSection>

      <LegalSection title="How refunds are paid">
        <p>
          Approved refunds go back to your original payment method. Your bank
          may take a few business days to show it. If it hasn&apos;t arrived
          after that, check with your bank or card provider first, then{" "}
          <Link href="/contact">contact us</Link>.
        </p>
      </LegalSection>

      <LegalSection title="Your legal rights">
        <p>
          This policy doesn&apos;t affect your statutory rights as a consumer.
          Under EU and UK rules, the 14-day right to cancel doesn&apos;t apply
          to goods made to your own specifications, but you&apos;re still
          protected if an item is faulty.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
