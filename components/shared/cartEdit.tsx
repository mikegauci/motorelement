"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { CartItem } from "@/hooks/useCart";
import { cartLineKey } from "@/lib/shop/upsells";
import { editHref, startCartEdit } from "@/components/shop/customizer/designHandoff";

export type CartEditAction = {
  label: string;
  href?: string;
  expanded?: boolean;
  onClick: (event: React.MouseEvent<HTMLElement>) => void;
};

let slugRequest: Promise<Map<string, string>> | null = null;

function loadProductSlugs() {
  if (!slugRequest) {
    slugRequest = fetch("/api/products")
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("Products unavailable"))))
      .then((data: { products?: { id: string; slug: string }[] }) =>
        new Map((data.products ?? []).map((product) => [product.id, product.slug]))
      )
      .catch(() => {
        slugRequest = null;
        return new Map<string, string>();
      });
  }
  return slugRequest;
}

function opensElsewhere(event: React.MouseEvent<HTMLElement>) {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;
}

export function useCartEditActions(enabled: boolean, onNavigate?: () => void) {
  const router = useRouter();
  const [slugs, setSlugs] = useState<Map<string, string> | null>(null);
  const [editingBrand, setEditingBrand] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    loadProductSlugs().then((map) => {
      if (active) setSlugs(map);
    });
    return () => {
      active = false;
    };
  }, [enabled]);

  const actionFor = useCallback(
    (item: CartItem): CartEditAction | null => {
      const label = `Edit ${item.name}`;
      if (item.lineKind === "brand") {
        const key = cartLineKey(item);
        const expanded = editingBrand === key;
        return {
          label,
          expanded,
          onClick: () => setEditingBrand(expanded ? null : key),
        };
      }
      if (item.listing) {
        return { label: `View ${item.name}`, href: item.listing.path, onClick: () => onNavigate?.() };
      }
      const slug = slugs?.get(item.productId);
      if (!slug) return null;
      const plain = `/product/${slug}`;
      const href = item.lineId ? editHref(slug, item.lineId) : plain;
      return {
        label,
        href,
        onClick: (event) => {
          if (opensElsewhere(event)) return;
          event.preventDefault();
          void startCartEdit(item, slug).then((ok) => {
            onNavigate?.();
            router.push(ok ? href : plain);
          });
        },
      };
    },
    [slugs, editingBrand, router, onNavigate]
  );

  const closeBrandEditor = useCallback(() => setEditingBrand(null), []);

  return { actionFor, editingBrand, closeBrandEditor };
}

export function EditTrigger({
  action,
  className,
  children,
}: {
  action: CartEditAction | null;
  className?: string;
  children: React.ReactNode;
}) {
  if (!action) return <span className={className}>{children}</span>;
  if (action.href) {
    return (
      <Link href={action.href} onClick={action.onClick} aria-label={action.label} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <button
      type="button"
      onClick={action.onClick}
      aria-label={action.label}
      aria-expanded={action.expanded}
      className={`text-left [letter-spacing:inherit] [text-transform:inherit] ${className ?? ""}`}
    >
      {children}
    </button>
  );
}
