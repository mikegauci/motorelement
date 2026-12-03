"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const adminLinks = [
  { href: "/admin/dashboard", label: "Dashboard" },
  { href: "/admin/studio", label: "Studio" },
  { href: "/admin/orders", label: "Orders" },
  { href: "/admin/customers", label: "Customers" },
  { href: "/admin/products", label: "Products" },
  { href: "/admin/illustrations", label: "Illustrations" },
];

export function AdminNav({ email }: { email: string | undefined }) {
  const pathname = usePathname();

  return (
    <div className="border-b border-border bg-obsidian">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-3">
        <nav className="flex flex-wrap items-center gap-6">
          <span className="font-heading text-lg text-white">ADMIN</span>
          {adminLinks.map((link) => {
            const active =
              pathname === link.href || pathname.startsWith(`${link.href}/`);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`font-sub text-sm font-bold uppercase tracking-widest transition-colors ${
                  active ? "text-ignition" : "text-muted hover:text-white"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
        {email && <span className="font-mono text-xs text-muted">{email}</span>}
      </div>
    </div>
  );
}
