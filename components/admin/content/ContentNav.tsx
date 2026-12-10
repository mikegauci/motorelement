"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/admin/content/homepage", label: "Homepage" },
  { href: "/admin/content/faq", label: "FAQ" },
  { href: "/admin/content/reviews", label: "Reviews" },
  { href: "/admin/content/about", label: "About" },
  { href: "/admin/content/policies", label: "Policies" },
  { href: "/admin/content/announcement", label: "Announcement bar" },
  { href: "/admin/content/conversion", label: "Conversion" },
];

export function ContentNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Content sections" className="flex flex-wrap gap-2">
      {LINKS.map((link) => {
        const active = pathname === link.href || pathname.startsWith(`${link.href}/`);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={`border px-3 py-2 font-sub text-xs font-bold uppercase tracking-widest transition-colors ${
              active ? "border-ignition text-white" : "border-border text-muted hover:border-white/30 hover:text-white"
            }`}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
