"use client";

import { useId, useRef, useState, type MouseEvent } from "react";
import { ShopLogo } from "./ShopLogo";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, ShoppingBag, User, Menu, X } from "lucide-react";
import { useCart } from "@/hooks/useCart";
import { Container } from "@/components/ui/Container";
import { PRIMARY_BUILD_HREF } from "@/components/shop/homeCta";
import {
  SHOP_ALL_HREF,
  SHOP_CATEGORIES,
  categoryHref,
} from "@/lib/shop/productCategories";
import { CARS_PATH } from "@/lib/cars/path";
import { GIFT_CARDS_PATH } from "@/lib/giftCards/options";
import { GIFTS_PATH } from "@/lib/shop/giftIdeas";
import { CORNER_PATH } from "@/lib/customersCorner/path";

const DESIGN_LABEL = "DESIGN YOURS";

const pageLinks = [
  { href: "/track-order", label: "TRACK ORDER" },
  { href: "/blog", label: "BLOG" },
  { href: "/about", label: "ABOUT" },
  { href: "/contact", label: "CONTACT" },
];

const mobileExtraLinks = [{ href: "/faq", label: "FAQ" }];

const navLinkClass =
  "font-sub font-bold uppercase tracking-widest text-sm transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white";

const designButtonClass =
  "inline-flex items-center justify-center bg-ignition font-sub text-sm font-bold uppercase tracking-widest text-white transition-colors hover:bg-ignition/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

function isActivePath(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function shopLinks(giftCards: boolean) {
  const links = [
    ...SHOP_CATEGORIES.map((category) => ({ href: categoryHref(category), label: category.label })),
    { href: GIFTS_PATH, label: "Gift ideas" },
  ];
  return giftCards ? [...links, { href: GIFT_CARDS_PATH, label: "Gift cards" }] : links;
}

function ShopMenu({ pathname, giftCards }: { pathname: string; giftCards: boolean }) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const active = isActivePath(pathname, SHOP_ALL_HREF);


  const closeAfterSelect = (event: MouseEvent<HTMLAnchorElement>) => {
    event.currentTarget.blur();
    setOpen(false);
  };

  return (
    <div
      ref={wrapperRef}
      className="relative"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={(event) => {
        if (!wrapperRef.current?.contains(event.relatedTarget as Node | null)) {
          setOpen(true);
        }
      }}
      onBlur={(event) => {
        if (!wrapperRef.current?.contains(event.relatedTarget as Node | null)) {
          setOpen(false);
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          setOpen(false);
          buttonRef.current?.focus();
        }
      }}
    >
      <div className="flex items-center gap-1">
        <Link
          href={SHOP_ALL_HREF}
          aria-current={active ? "page" : undefined}
          className={`${navLinkClass} ${active ? "text-white" : "text-muted"}`}
        >
          SHOP
        </Link>
        <button
          ref={buttonRef}
          type="button"
          aria-expanded={open}
          aria-controls={menuId}
          aria-label="Shop categories"
          onClick={() => setOpen((value) => !value)}
          className="text-muted transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
        >
          <ChevronDown
            size={16}
            className={`transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>
      </div>
      <div
        id={menuId}
        hidden={!open}
        className="absolute left-1/2 top-full z-50 -translate-x-1/2 pt-4"
      >
        <ul className="min-w-[200px] border border-border bg-carbon py-2 shadow-xl">
          <li>
            <Link
              href={SHOP_ALL_HREF}
              onClick={closeAfterSelect}
              className="block px-5 py-2 font-sub text-xs font-bold uppercase tracking-widest text-white transition-colors hover:bg-white/5 focus-visible:bg-white/10 focus-visible:outline-none"
            >
              Shop all
            </Link>
          </li>
          {shopLinks(giftCards).map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                onClick={closeAfterSelect}
                className="block px-5 py-2 font-sub text-xs font-bold uppercase tracking-widest text-muted transition-colors hover:bg-white/5 hover:text-white focus-visible:bg-white/10 focus-visible:text-white focus-visible:outline-none"
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function Header({ giftCards, cars, corner }: { giftCards: boolean; cars: boolean; corner: boolean }) {
  const navLinks = [
    ...(cars ? [{ href: CARS_PATH, label: "CARS" }] : []),
    ...(corner ? [{ href: CORNER_PATH, label: "CUSTOMER'S CORNER" }] : []),
    ...pageLinks,
  ];
  const [mobileOpen, setMobileOpen] = useState(false);
  const { totalItems, openCart } = useCart();
  const pathname = usePathname() ?? "";

  const [menuPath, setMenuPath] = useState(pathname);
  if (menuPath !== pathname) {
    setMenuPath(pathname);
    setMobileOpen(false);
  }

  return (
    <header className="sticky top-0 z-50 bg-carbon">
      <Container className="flex items-center justify-between py-4">
        <Link href="/">
          <ShopLogo />
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-6 lg:flex xl:gap-8">
          <Link href={PRIMARY_BUILD_HREF} className={`${designButtonClass} h-10 px-5`}>
            {DESIGN_LABEL}
          </Link>
          <ShopMenu key={pathname} pathname={pathname} giftCards={giftCards} />
          {navLinks.map((link) => {
            const active = isActivePath(pathname, link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`${navLinkClass} ${active ? "text-white" : "text-muted"}`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-4">
          <button
            onClick={openCart}
            className="relative text-muted transition-colors hover:text-white"
            aria-label="Cart"
          >
            <ShoppingBag size={20} />
            {totalItems > 0 && (
              <span className="absolute -right-2 -top-2 flex h-4 w-4 items-center justify-center bg-ignition text-[10px] font-bold text-white">
                {totalItems}
              </span>
            )}
          </button>
          <Link
            href="/account"
            className="text-muted transition-colors hover:text-white"
            aria-label="Account"
          >
            <User size={20} />
          </Link>
          <button
            className="text-muted transition-colors hover:text-white lg:hidden"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileOpen}
            aria-controls="mobile-menu"
            onClick={() => setMobileOpen(!mobileOpen)}
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </Container>

      {mobileOpen && (
        <nav
          id="mobile-menu"
          aria-label="Mobile"
          className="max-h-[calc(100dvh-64px)] overflow-y-auto border-t border-border bg-carbon px-6 py-6 lg:hidden"
        >
          <Link
            href={PRIMARY_BUILD_HREF}
            onClick={() => setMobileOpen(false)}
            className={`${designButtonClass} min-h-[52px] w-full px-6`}
          >
            {DESIGN_LABEL}
          </Link>
          <ul className="mt-6 space-y-5">
            <li>
              <Link
                href={SHOP_ALL_HREF}
                onClick={() => setMobileOpen(false)}
                className={`block ${navLinkClass} ${isActivePath(pathname, SHOP_ALL_HREF) ? "text-white" : "text-muted"}`}
              >
                SHOP
              </Link>
              <ul className="mt-3 space-y-3 border-l border-border pl-4">
                {shopLinks(giftCards).map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      onClick={() => setMobileOpen(false)}
                      className="block font-sub text-xs font-bold uppercase tracking-widest text-muted transition-colors hover:text-white"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
            {navLinks.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className={`block ${navLinkClass} ${isActivePath(pathname, link.href) ? "text-white" : "text-muted"}`}
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
          <ul className="mt-6 space-y-4 border-t border-border pt-6">
            {mobileExtraLinks.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className="block font-sub text-xs font-bold uppercase tracking-widest text-muted transition-colors hover:text-white"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}
