import type { Metadata } from "next";
import Link from "next/link";
import { Mail } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { ContactForm } from "@/components/shop/contact/ContactForm";
import { SOCIAL_LINKS, SUPPORT_EMAIL } from "@/lib/shop/siteInfo";

export const metadata: Metadata = {
  title: "Contact — Motor Element",
  description:
    "Questions about your custom car tee, an order or a design? Send Motor Element a message.",
};

export default function ContactPage() {
  return (
    <div className="bg-void py-16 md:py-24">
      <Container>
        <div className="grid gap-12 lg:grid-cols-[1fr_1.4fr] lg:gap-20">
          <div>
            <SectionLabel>SUPPORT</SectionLabel>
            <h1 className="mt-2 font-heading text-[44px] leading-none text-white md:text-display">
              GET IN TOUCH
            </h1>
            <p className="mt-6 max-w-md text-base leading-relaxed text-white/80">
              Questions about a design, your order or a product? Send us a
              message. If it&apos;s about an order, add your order number so we
              can find it fast.
            </p>

            <div className="mt-10 space-y-6 border-t border-border pt-8">
              <div>
                <p className="font-sub text-xs font-bold uppercase tracking-widest text-muted">Email</p>
                <a
                  href={`mailto:${SUPPORT_EMAIL}`}
                  className="mt-2 inline-flex items-center gap-2 text-white transition-colors hover:text-ignition"
                >
                  <Mail size={16} aria-hidden />
                  {SUPPORT_EMAIL}
                </a>
              </div>
              <div>
                <p className="font-sub text-xs font-bold uppercase tracking-widest text-muted">Quick answers</p>
                <ul className="mt-2 space-y-1 text-sm">
                  <li>
                    <Link href="/track-order" className="text-white/80 transition-colors hover:text-white">Track your order</Link>
                  </li>
                  <li>
                    <Link href="/login" className="text-white/80 transition-colors hover:text-white">Sign in to see all your orders</Link>
                  </li>
                  <li>
                    <Link href="/faq" className="text-white/80 transition-colors hover:text-white">FAQ</Link>
                  </li>
                  <li>
                    <Link href="/shipping" className="text-white/80 transition-colors hover:text-white">Shipping</Link>
                  </li>
                  <li>
                    <Link href="/returns" className="text-white/80 transition-colors hover:text-white">Returns &amp; refunds</Link>
                  </li>
                </ul>
              </div>
              <div>
                <p className="font-sub text-xs font-bold uppercase tracking-widest text-muted">Follow the builds</p>
                <div className="mt-2 flex gap-4 text-sm">
                  <a href={SOCIAL_LINKS.instagram} target="_blank" rel="noopener noreferrer" className="text-white/80 transition-colors hover:text-white">Instagram</a>
                  <a href={SOCIAL_LINKS.facebook} target="_blank" rel="noopener noreferrer" className="text-white/80 transition-colors hover:text-white">Facebook</a>
                </div>
              </div>
            </div>
          </div>

          <div className="relative">
            <ContactForm supportEmail={SUPPORT_EMAIL} />
          </div>
        </div>
      </Container>
    </div>
  );
}
