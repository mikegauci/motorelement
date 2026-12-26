import { ShopLogo } from "./ShopLogo";
import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { CookieSettingsButton } from "@/components/shared/CookieConsent";
import { PRIMARY_BUILD_HREF } from "@/components/shop/homeCta";
import { SOCIAL_LINKS, SUPPORT_EMAIL } from "@/lib/shop/siteInfo";
import { getContent } from "@/lib/content/queries";
import { creatorsPromoted } from "@/lib/creators/settings";
import { CREATORS_PATH } from "@/lib/creators/terms";
import { CARS_PATH } from "@/lib/cars/path";
import { promotedCars } from "@/lib/cars/promoted";
import { GIFT_CARDS_PATH } from "@/lib/giftCards/options";
import { giftCardsPromoted } from "@/lib/giftCards/sales";
import { GIFTS_PATH } from "@/lib/shop/giftIdeas";

const shopLinks = [
  { href: PRIMARY_BUILD_HREF, label: "Design your tee" },
  { href: "/products", label: "Shop all" },
  { href: GIFTS_PATH, label: "Gift ideas" },
  { href: "/about", label: "About" },
  { href: "/blog", label: "Blog" },
  { href: "/customers-corner", label: "Customer's Corner" },
];

const supportLinks = [
  { href: "/track-order", label: "Track your order" },
  { href: "/account", label: "My account" },
  { href: "/faq", label: "FAQ" },
  { href: "/shipping", label: "Shipping" },
  { href: "/returns", label: "Returns" },
  { href: "/contact", label: "Contact" },
];

const legalLinkClass =
  "text-xs text-muted uppercase tracking-widest transition-colors hover:text-white";

export async function Footer() {
  const [content, giftCards, creators, cars] = await Promise.all([
    getContent("footer"),
    giftCardsPromoted(),
    creatorsPromoted(),
    promotedCars(),
  ]);

  return (
    <footer className="bg-obsidian border-t border-border">
      <Container className="py-12">
        <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
          <div className="col-span-2 md:col-span-1">
            <ShopLogo />
            <p className="mt-3 max-w-xs text-sm text-muted">
              {content.description} {content.slogan}
            </p>
          </div>

          <FooterColumn
            title="Shop"
            links={[
              ...shopLinks,
              ...(cars.length > 0 ? [{ href: CARS_PATH, label: "Cars" }] : []),
              ...(giftCards ? [{ href: GIFT_CARDS_PATH, label: "Gift cards" }] : []),
              ...(creators ? [{ href: CREATORS_PATH, label: "Creators" }] : []),
            ]}
          />
          <FooterColumn title="Support" links={supportLinks} />

          <div className="col-span-2 md:col-span-1">
            <h4 className="font-sub font-bold uppercase tracking-widest text-label text-muted mb-4">
              Get in touch
            </h4>
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="text-sm text-muted transition-colors hover:text-white"
            >
              {SUPPORT_EMAIL}
            </a>
            <div className="mt-4 flex items-center gap-4">
              <a
                href={SOCIAL_LINKS.instagram}
                target="_blank"
                rel="noopener noreferrer"
                className="text-muted transition-colors hover:text-white"
                aria-label="Motor Element on Instagram"
              >
                <InstagramIcon />
              </a>
              <a
                href={SOCIAL_LINKS.facebook}
                target="_blank"
                rel="noopener noreferrer"
                className="text-muted transition-colors hover:text-white"
                aria-label="Motor Element on Facebook"
              >
                <FacebookIcon />
              </a>
              <a
                href={SOCIAL_LINKS.tiktok}
                target="_blank"
                rel="noopener noreferrer"
                className="text-muted transition-colors hover:text-white"
                aria-label="Motor Element on TikTok"
              >
                <TikTokIcon />
              </a>
              <a
                href={SOCIAL_LINKS.etsy}
                target="_blank"
                rel="noopener noreferrer"
                className="text-muted transition-colors hover:text-white"
                aria-label="Motor Element on Etsy (opens in a new tab)"
              >
                <EtsyIcon />
              </a>
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col-reverse items-center justify-between gap-4 border-t border-border pt-8 md:flex-row">
          <p className="text-center text-xs text-muted uppercase tracking-widest">
            &copy; {new Date().getFullYear()} {content.copyright} {content.slogan}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            <Link href="/terms" className={legalLinkClass}>
              Terms
            </Link>
            <Link href="/privacy" className={legalLinkClass}>
              Privacy
            </Link>
            <CookieSettingsButton className={legalLinkClass} />
          </div>
        </div>
      </Container>
    </footer>
  );
}

function FooterColumn({
  title,
  links,
}: {
  title: string;
  links: { href: string; label: string }[];
}) {
  return (
    <div>
      <h4 className="font-sub font-bold uppercase tracking-widest text-label text-muted mb-4">
        {title}
      </h4>
      <ul className="space-y-2">
        {links.map((link) => (
          <li key={link.href}>
            <Link
              href={link.href}
              className="text-sm text-muted transition-colors hover:text-white"
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function InstagramIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
    </svg>
  );
}

function FacebookIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
    </svg>
  );
}

function TikTokIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" />
    </svg>
  );
}

// Etsy mark from Simple Icons.
function EtsyIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M8.559 2.445c0-.325.033-.52.59-.52h7.465c1.3 0 2.02 1.11 2.54 3.193l.42 1.666h1.27c.23-4.728.43-6.784.43-6.784s-3.196.36-5.09.36H6.635L1.521.196v1.37l1.725.326c1.21.24 1.5.496 1.6 1.606 0 0 .11 3.27.11 8.64 0 5.385-.09 8.61-.09 8.61 0 .973-.39 1.333-1.59 1.573l-1.722.33V24l5.13-.165h8.55c1.935 0 6.39.165 6.39.165.105-1.17.75-6.48.855-7.064h-1.2l-1.284 2.91c-1.005 2.28-2.476 2.445-4.11 2.445h-4.906c-1.63 0-2.415-.64-2.415-2.05V12.8s3.62 0 4.79.096c.912.064 1.463.325 1.76 1.598l.39 1.695h1.41l-.09-4.278.192-4.305h-1.391l-.45 1.89c-.283 1.244-.48 1.47-1.754 1.6-1.666.17-4.815.14-4.815.14V2.45h-.05z" />
    </svg>
  );
}
