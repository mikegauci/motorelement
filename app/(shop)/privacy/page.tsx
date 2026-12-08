import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, LegalSection, ToConfirm } from "@/components/shop/legal/LegalPage";
import { CookieSettingsButton } from "@/components/shared/CookieConsent";
import { LEGAL_LAST_UPDATED, SUPPORT_EMAIL } from "@/lib/shop/siteInfo";

export const metadata: Metadata = {
  title: "Privacy Policy — Motor Element",
  description:
    "How Motor Element collects, uses and protects your personal data, photos and order details.",
};

export default function PrivacyPage() {
  return (
    <LegalPage
      eyebrow="LEGAL"
      title="PRIVACY POLICY"
      updated={LEGAL_LAST_UPDATED}
      intro={
        <p>
          This policy explains what personal data Motor Element collects when
          you use this website, why we collect it, who we share it with and
          the choices you have.
        </p>
      }
    >
      <LegalSection title="Who we are">
        <p>
          Motor Element (<ToConfirm>registered legal name and company number</ToConfirm>,{" "}
          <ToConfirm>registered address</ToConfirm>) is the controller of
          your personal data. Contact us about privacy at{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
        </p>
      </LegalSection>

      <LegalSection title="What we collect">
        <ul>
          <li>
            <strong>Order details:</strong> your name, email address, shipping
            address and what you ordered.
          </li>
          <li>
            <strong>Payment:</strong> payments are handled by Stripe. We never
            see or store your full card details.
          </li>
          <li>
            <strong>Your photos and designs:</strong> the car photos you
            upload, your notes, and the artwork, backgrounds and text you
            create in the designer.
          </li>
          <li>
            <strong>Account details:</strong> your email address and sign-in
            session if you create an account.
          </li>
          <li>
            <strong>Messages:</strong> what you send us through the contact
            form or by email.
          </li>
          <li>
            <strong>Technical data:</strong> basic request data such as IP
            address, used to keep the site secure and to limit abuse.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="How we use it">
        <ul>
          <li>To create your artwork, take payment, print and ship your order (contract).</li>
          <li>To send order confirmations, shipping updates and replies to your messages (contract and legitimate interest).</li>
          <li>To prevent fraud and abuse of the site, such as rate-limiting the design tools (legitimate interest).</li>
          <li>To keep records we are legally required to keep, such as tax and accounting records (legal obligation).</li>
          <li>
            To feature your build in our gallery, <strong>only</strong> if
            you tick the opt-in box when you order (consent). You can withdraw
            this at any time.
          </li>
          <li>
            To email you about new designs and offers, <strong>only</strong>{" "}
            if you tick the marketing box at checkout (consent). We record
            when and where you opted in. You can unsubscribe at any time by
            emailing us.
          </li>
        </ul>
        <p>We don&apos;t sell your personal data.</p>
      </LegalSection>

      <LegalSection title="Who we share it with">
        <p>We use these service providers to run the shop:</p>
        <ul>
          <li><strong>Stripe</strong> for payments and checkout.</li>
          <li><strong>Printify</strong> and its print facilities, which receive your name, shipping address and artwork to make and ship your order.</li>
          <li><strong>fal.ai</strong>, which processes your car photo and notes to generate the illustration using AI image models.</li>
          <li><strong>Supabase</strong> for our database, accounts and file storage.</li>
          <li><strong>Resend</strong> to send order and support emails.</li>
          <li><strong>Vercel</strong> to host the website.</li>
        </ul>
        <p>
          Some of these providers process data outside the UK and EU, such as
          in the United States. Where they do, transfers are covered by
          safeguards such as the European Commission&apos;s Standard
          Contractual Clauses.
        </p>
      </LegalSection>

      <LegalSection title="How long we keep it">
        <p>
          We keep order records for as long as we need them for your order,
          customer support and our legal and tax obligations.{" "}
          <ToConfirm>retention periods for orders, uploaded photos, unused designs and contact messages</ToConfirm>
        </p>
      </LegalSection>

      <LegalSection id="cookies" title="Cookies">
        <p>
          We only use cookies and browser storage that the site needs to work:
        </p>
        <ul>
          <li>a sign-in session cookie if you log in to your account;</li>
          <li>browser storage that remembers your cart; and</li>
          <li>a cookie that remembers your cookie choice.</li>
        </ul>
        <p>
          We don&apos;t use analytics or advertising cookies today. If we add
          them, they will only load after you choose &ldquo;Accept&rdquo; in
          the cookie banner. You can change your choice at any time:
        </p>
        <p>
          <CookieSettingsButton />
        </p>
      </LegalSection>

      <LegalSection title="Your rights">
        <p>
          Depending on where you live, you can ask to access, correct, delete
          or receive a copy of your personal data, object to or restrict how
          we use it, and withdraw consent. California residents can also ask
          what we collect and ask us to delete it; we don&apos;t sell or share
          personal data for cross-context advertising.
        </p>
        <p>
          To make a request, email{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. You also
          have the right to complain to your local data protection authority.{" "}
          <ToConfirm>lead supervisory authority, e.g. Malta IDPC or UK ICO</ToConfirm>
        </p>
      </LegalSection>

      <LegalSection title="Children">
        <p>
          This site isn&apos;t aimed at children under 16, and we don&apos;t
          knowingly collect their data.
        </p>
      </LegalSection>

      <LegalSection title="Changes">
        <p>
          We may update this policy. The date at the top shows when it last
          changed. Questions? <Link href="/contact">Contact us</Link>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
