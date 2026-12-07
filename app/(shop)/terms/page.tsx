import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, LegalSection, ToConfirm } from "@/components/shop/legal/LegalPage";
import { LEGAL_LAST_UPDATED, SUPPORT_EMAIL } from "@/lib/shop/siteInfo";

export const metadata: Metadata = {
  title: "Terms of Service — Motor Element",
  description:
    "The terms that apply when you use the Motor Element website and order custom car apparel and merch.",
};

export default function TermsPage() {
  return (
    <LegalPage
      eyebrow="LEGAL"
      title="TERMS OF SERVICE"
      updated={LEGAL_LAST_UPDATED}
      intro={
        <p>
          These terms apply when you use motorelement.com and when you buy
          from us. By placing an order you agree to them, so please read them
          along with our <Link href="/privacy">privacy policy</Link>,{" "}
          <Link href="/shipping">shipping</Link> and{" "}
          <Link href="/returns">returns</Link> pages.
        </p>
      }
    >
      <LegalSection title="About us">
        <p>
          This website is run by Motor Element (
          <ToConfirm>registered legal name, company number and registered address</ToConfirm>
          ). You can reach us at{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
        </p>
      </LegalSection>

      <LegalSection title="Custom, made-to-order products">
        <p>
          Our products are printed on demand with the design you create. The
          live mockup and previews show how your design will look, but
          colors and placement on the finished product can vary slightly
          because of screens, fabrics and the print process.
        </p>
        <p>
          Because items are made to your specifications, they can&apos;t be
          returned for a change of mind. Faulty or damaged items are covered
          by our <Link href="/returns">returns policy</Link>.
        </p>
      </LegalSection>

      <LegalSection title="Your photos and designs">
        <ul>
          <li>
            You must own the photos you upload, or have permission to use
            them. Don&apos;t upload anything illegal, hateful, or that infringes
            someone else&apos;s rights.
          </li>
          <li>
            You keep ownership of your photos. You give us permission to use
            them, and the designs made from them, to create, show you and
            fulfil your order.
          </li>
          <li>
            We only show your build publicly, for example in our gallery, if
            you opt in when you order.
          </li>
          <li>
            Logos, badges and brand names on cars belong to their owners. We
            may refuse or cancel orders containing artwork we believe
            infringes trademarks or other rights, and refund you in full.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="AI-generated artwork">
        <p>
          Illustrations are created with AI image models from your photo and
          notes. Results are artistic interpretations and may not match every
          detail of your car. With AI illustrations you see the finished
          design before you order, so please check it carefully before you
          pay.
        </p>
      </LegalSection>

      <LegalSection title="Prices and payment">
        <p>
          Prices are shown in US dollars and are confirmed at checkout.
          Payment is taken by Stripe when you place your order.{" "}
          <ToConfirm>whether prices include VAT/sales tax</ToConfirm>
        </p>
        <p>
          We may cancel an order if a product is shown at a clearly wrong
          price or can&apos;t be fulfilled. If we do, you&apos;ll get a full
          refund.
        </p>
      </LegalSection>

      <LegalSection title="Shipping and delivery">
        <p>
          Delivery times are estimates. See our{" "}
          <Link href="/shipping">shipping page</Link> for where we ship and
          how long it takes.
        </p>
      </LegalSection>

      <LegalSection title="Our liability">
        <p>
          Nothing in these terms limits liability that can&apos;t be limited
          by law, or your statutory rights as a consumer. Otherwise, our
          total liability for any order is limited to the amount you paid
          for it, and we aren&apos;t liable for losses that weren&apos;t
          foreseeable.
        </p>
      </LegalSection>

      <LegalSection title="Governing law">
        <p>
          These terms are governed by the laws of{" "}
          <ToConfirm>governing-law country</ToConfirm>. If you&apos;re a
          consumer, you also keep the protection of the mandatory laws of the
          country where you live.
        </p>
      </LegalSection>

      <LegalSection title="Changes">
        <p>
          We may update these terms from time to time. The version in force
          when you place your order applies to that order.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
