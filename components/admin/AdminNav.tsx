"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const adminLinks = [
  { href: "/admin/dashboard", label: "Dashboard" },
  { href: "/admin/studio", label: "Studio" },
  { href: "/admin/orders", label: "Orders" },
  { href: "/admin/customers", label: "Customers" },
  { href: "/admin/discounts", label: "Discounts" },
  { href: "/admin/messages", label: "Messages" },
  { href: "/admin/products", label: "Products" },
  { href: "/admin/generations", label: "Generations" },
  { href: "/admin/customers-corner", label: "Customer's Corner" },
  { href: "/admin/content", label: "Content" },
];

export function AdminNav({ email }: { email: string | undefined }) {
  const pathname = usePathname();

  return (
    <div className="border-b border-border bg-obsidian">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <span className="shrink-0 font-heading text-lg text-white">ADMIN</span>
        <nav className="-my-3 flex min-w-0 flex-1 items-center gap-5 overflow-x-auto py-3 [scrollbar-width:none] sm:gap-6">
          {adminLinks.map((link) => {
            const active =
              pathname === link.href || pathname.startsWith(`${link.href}/`);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`shrink-0 font-sub text-sm font-bold uppercase tracking-widest transition-colors ${
                  active ? "text-ignition" : "text-muted hover:text-white"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
        {email && (
          <span className="hidden shrink-0 font-mono text-xs text-muted lg:inline">
            {email}
          </span>
        )}
      </div>
    </div>
  );
}
