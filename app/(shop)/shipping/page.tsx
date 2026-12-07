import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, LegalSection, ToConfirm } from "@/components/shop/legal/LegalPage";
import { LEGAL_LAST_UPDATED, SHIPPING_COUNTRIES, SUPPORT_EMAIL } from "@/lib/shop/siteInfo";
import { PRODUCTION_DAYS, SHIPPING_DAYS } from "@/lib/shop/productContent";

export const metadata: Metadata = {
  title: "Shipping — Motor Element",
  description:
    "Where we ship, how long production and delivery take, and how tracking works for your custom Motor Element order.",
};

export default function ShippingPage() {
  return (
    <LegalPage
      eyebrow="SUPPORT"
      title="SHIPPING"
      updated={LEGAL_LAST_UPDATED}
      intro={
        <p>
          Every Motor Element piece is printed to order for you, then shipped
          straight from our print partner&apos;s production facility.
        </p>
      }
    >
      <LegalSection title="Shipping cost">
        <p>
          <strong>Shipping is free</strong> on every order. There are no
          shipping fees added at checkout.
        </p>
      </LegalSection>

      <LegalSection title="Where we ship">
        <p>We currently deliver to these {SHIPPING_COUNTRIES.length} countries:</p>
        <ul className="!list-none !space-y-0 !pl-0 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3">
          {SHIPPING_COUNTRIES.map((country) => (
            <li key={country.code} className="!pl-0">
              {country.name}
            </li>
          ))}
        </ul>
        <p>
          Not on the list? <Link href="/contact">Get in touch</Link> and
          we&apos;ll let you know if we can help.
        </p>
      </LegalSection>

      <LegalSection title="How long it takes">
        <p>Delivery time has two parts:</p>
        <ul>
          <li>
            <strong>Production:</strong> {PRODUCTION_DAYS}. Your design is
            printed, checked and packed after you order.
          </li>
          <li>
            <strong>Delivery:</strong> usually {SHIPPING_DAYS}, depending on
            your country.{" "}
            <ToConfirm>delivery estimates per region, e.g. US / UK &amp; EU / Australia &amp; NZ</ToConfirm>
          </li>
        </ul>
        <p>
          Orders that include a designer illustration start production once
          the artwork is finished, so they take longer than AI orders.{" "}
          <ToConfirm>designer artwork turnaround time</ToConfirm>
        </p>
        <p>
          We don&apos;t currently offer expedited shipping.
        </p>
      </LegalSection>

      <LegalSection title="Tracking">
        <p>
          You&apos;ll get an email with your tracking link as soon as your
          order leaves the facility. Tracking can take a few business days to
          show its first update.
        </p>
        <p>
          Items in the same order are sometimes printed at different
          facilities and arrive in separate packages.
        </p>
      </LegalSection>

      <LegalSection title="Customs, duties and taxes">
        <p>
          Orders shipped across borders may be charged import duties or taxes
          by your country&apos;s customs office. These charges are set by your
          local authorities and are not included in our prices.{" "}
          <ToConfirm>who pays duties/VAT for UK, EU, CH and NO deliveries</ToConfirm>
        </p>
      </LegalSection>

      <LegalSection title="Address problems">
        <p>
          Please double-check your shipping address at checkout. If a parcel
          is returned because the address was incomplete or incorrect, we can
          re-send it once you confirm the right address, but the re-shipping
          cost is paid by you.
        </p>
        <p>
          Spotted a mistake right after ordering? Email{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> straight
          away. We&apos;ll fix it if your order hasn&apos;t gone into
          production yet.
        </p>
      </LegalSection>

      <LegalSection title="Lost or damaged parcels">
        <p>
          If your tracking hasn&apos;t moved in a while, or your order arrives
          damaged, see our <Link href="/returns">returns policy</Link> or{" "}
          <Link href="/contact">contact us</Link> with your order number.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
