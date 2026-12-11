import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { CookieSettingsButton } from "@/components/shared/CookieConsent";
import { PRIMARY_BUILD_HREF } from "@/components/shop/homeCta";
import { SOCIAL_LINKS, SUPPORT_EMAIL } from "@/lib/shop/siteInfo";

const shopLinks = [
  { href: PRIMARY_BUILD_HREF, label: "Design your tee" },
  { href: "/products", label: "Shop all" },
  { href: "/about", label: "About" },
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

export function Footer() {
  return (
    <footer className="bg-obsidian border-t border-border">
      <Container className="py-12">
        <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
          <div className="col-span-2 md:col-span-1">
            <span className="font-heading text-2xl text-white">
              MOTOR ELEMENT
            </span>
            <p className="mt-3 max-w-xs text-sm text-muted">
              Motor Element is a premium custom car apparel designed by you,
              powered by AI, and delivered with brute force quality.
              JDM-inspired, built for the street.
            </p>
          </div>

          <FooterColumn title="Shop" links={shopLinks} />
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
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col-reverse items-center justify-between gap-4 border-t border-border pt-8 md:flex-row">
          <p className="text-center text-xs text-muted uppercase tracking-widest">
            &copy; {new Date().getFullYear()} Motor Element. All rights
            reserved. JDM Culture. Underground Soul.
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
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
    </svg>
  );
}

function FacebookIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
    </svg>
  );
}
