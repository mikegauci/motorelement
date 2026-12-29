"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  type LucideIcon, Bell, Car, Coins, CarFront, ChevronDown, ChevronRight, ExternalLink, Files, GalleryHorizontalEnd, Share2,
  LayoutDashboard, LineChart, Mail, Menu, MessagesSquare, Package, PanelLeft, Search,
  Shield, ShoppingBag, Sparkles, Tags, Users, WandSparkles, X,
  BadgePercent, CalendarHeart, Gift, HeartHandshake, Megaphone,
} from "lucide-react";
import { SignOutButton } from "@/components/shop/orders/SignOutButton";
import { contentLinks } from "./content/links";
import { Modal } from "./ui/Modal";

type Destination = { label: string; href: string };
type Item = Destination & { icon: LucideIcon; links?: Destination[] };
const groups: { title: string; items: Item[] }[] = [
  { title: "Overview", items: [
    { label: "Dashboard", href: "/admin/dashboard", icon: LayoutDashboard },
    { label: "Security", href: "/admin/security", icon: Shield },
    { label: "Analytics", href: "/admin/analytics", icon: LineChart },
    { label: "AI costs", href: "/admin/costs", icon: Coins },
  ] },
  { title: "Commerce", items: [
    { label: "Orders", href: "/admin/orders", icon: ShoppingBag, links: [
      { label: "All orders", href: "/admin/orders" },
      { label: "Order history", href: "/admin/orders/history" },
    ] },
    { label: "Products", href: "/admin/products", icon: Package },
    { label: "Customers", href: "/admin/customers", icon: Users },
    { label: "Discounts", href: "/admin/discounts", icon: Tags },
    { label: "Offers", href: "/admin/offers", icon: BadgePercent },
    { label: "Gift cards", href: "/admin/gift-cards", icon: Gift },
    { label: "Referrals", href: "/admin/referrals", icon: HeartHandshake },
    { label: "Creators", href: "/admin/creators", icon: Megaphone },
    { label: "Gift reminders", href: "/admin/gift-reminders", icon: CalendarHeart },
  ] },
  { title: "Creative", items: [
    { label: "Studio", href: "/admin/studio", icon: WandSparkles },
    { label: "Generations", href: "/admin/generations", icon: Sparkles },
    { label: "Car library", href: "/admin/car-library", icon: CarFront },
  ] },
  { title: "Engagement", items: [
    { label: "Messages", href: "/admin/messages", icon: MessagesSquare },
    { label: "Emails", href: "/admin/emails", icon: Mail },
    { label: "Customer’s Corner", href: "/admin/customers-corner", icon: GalleryHorizontalEnd, links: [
      { label: "Gallery", href: "/admin/customers-corner" },
      { label: "Listed designs", href: "/admin/customers-corner/listings" },
      { label: "Payouts", href: "/admin/customers-corner/payouts" },
    ] },
    { label: "Shared artwork", href: "/admin/shared-designs", icon: Share2 },
  ] },
  { title: "Website", items: [
    { label: "Blog", href: "/admin/blog", icon: Files },
    { label: "Cars", href: "/admin/cars", icon: Car },
    { label: "Content", href: "/admin/content", icon: Files, links: contentLinks },
  ] },
];
const pages = groups.flatMap(g => g.items.flatMap(item =>
  [item, ...(item.links ?? []).filter(l => l.href !== item.href)]
));
const endpoint = "/api/admin/navigation";

function Sidebar({ compact, close }: { compact: boolean; close?: () => void }) {
  const path = usePathname();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  useEffect(() => {
    const parent = pages.find(p => path.startsWith(p.href + "/") || path === p.href);
    if (parent) setExpanded(prev => ({ ...prev, [parent.href]: true }));
  }, [path]);

  return (
    <nav aria-label="Admin navigation" className="me-nav">
      <div className="flex h-16 shrink-0 items-center gap-3 px-1">
        <Link href="/admin/dashboard" onClick={close} className="flex items-center gap-3" aria-label="Motor Element dashboard">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-ignition text-xl font-black italic">M</span>
          {!compact && <span className="font-semibold tracking-tight">Motor Element</span>}
        </Link>
        {close && <button className="ml-auto" onClick={close} aria-label="Close navigation"><X size={20}/></button>}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pb-5">
        {groups.map(group => (
          <div key={group.title} className="me-group">
            {!compact && <p>{group.title}</p>}
            {group.items.map(({ label, href, icon: Icon, links }) => {
              const active = path === href || path.startsWith(href + "/");
              const open = expanded[href] && !compact;
              return (
                <div key={href}>
                  <div className="me-row" data-active={active}>
                    <Link href={href} onClick={close} title={label} aria-label={label}
                      aria-current={active && (!links || !open) ? "page" : undefined}>
                      <Icon size={17}/>{!compact && label}
                    </Link>
                    {links && !compact && (
                      <button aria-expanded={!!open} aria-label={`Toggle ${label}`}
                        onClick={() => setExpanded(prev => ({ ...prev, [href]: !open }))}>
                        <ChevronDown size={15} className={open ? "" : "-rotate-90"}/>
                      </button>
                    )}
                  </div>
                  {links && open && <div className="me-sub">
                    {links.map(l => <Link key={l.href} href={l.href} onClick={close}
                      aria-current={path === l.href || (l.href !== href && path.startsWith(l.href + "/")) ? "page" : undefined}>
                      {l.label}
                    </Link>)}
                  </div>}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div className="me-row shrink-0 border-t border-border">
        <Link href="/" title="View store" aria-label="View store"><ExternalLink size={17}/>{!compact && "View store"}</Link>
      </div>
    </nav>
  );
}

function SearchBox({ close }: { close: () => void }) {
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<Destination[]>([]);
  const [status, setStatus] = useState("");
  const q = term.trim();
  useEffect(() => {
    setResults([]);
    if (q.length < 2) { setStatus(""); return; }
    const controller = new AbortController();
    setStatus("Searching…");
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(endpoint + "?q=" + encodeURIComponent(q), { signal: controller.signal });
        if (!res.ok) throw Error();
        const rows = await res.json();
        if (!controller.signal.aborted) {
          setResults(rows);
          setStatus(rows.length ? "" : "No matching records");
        }
      } catch {
        if (!controller.signal.aborted) setStatus("Couldn’t load records. Try again.");
      }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [q]);
  const matches = pages.filter(p => p.label.toLowerCase().includes(q.toLowerCase()));
  return <>
    <input data-initial-focus type="search" aria-label="Search admin" placeholder="Search pages, orders, customers, products, messages"
      className="w-full border border-border bg-carbon p-3 text-sm" maxLength={100}
      value={term} onChange={e => setTerm(e.target.value)}/>
    <div className="mt-3 max-h-[50dvh] overflow-y-auto">
      {[...matches, ...results].map(r => <Link className="block break-words rounded-md p-2 text-sm hover:bg-carbon"
        key={r.href} href={r.href} onClick={close}>{r.label}</Link>)}
      <p role="status" className="text-sm text-muted">{status}</p>
    </div>
  </>;
}

type Alerts = { orders: number; messages: number };

export function AdminNav({ email, children }: { email?: string; children: ReactNode }) {
  const path = usePathname();
  const [compact, setCompact] = useState(false);
  const [panel, setPanel] = useState<"search" | "alerts" | "profile" | null>(null);
  const [alerts, setAlerts] = useState<Alerts | null | undefined>();
  const drawer = useRef<HTMLDialogElement>(null);
  const tools = useRef<HTMLDivElement>(null);
  const close = () => setPanel(null);
  useEffect(() => {
    try {
      setCompact(localStorage.getItem("admin-compact") === "true");
    } catch { /* Storage is optional in private browsing. */ }
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") close();
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && !document.querySelector("dialog[open]")) {
        e.preventDefault();
        setPanel("search");
      }
    }
    function outside(e: Event) {
      if (!tools.current?.contains(e.target as Node)) setPanel(p => p === "search" ? p : null);
    }
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", outside);
    };
  }, []);
  useEffect(() => { close(); drawer.current?.close(); }, [path]);
  const showingAlerts = panel === "alerts";
  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { signal: controller.signal }).then(r => r.ok ? r.json() : null)
      .then(data => { if (!controller.signal.aborted) setAlerts(data); })
      .catch(() => { if (!controller.signal.aborted) setAlerts(null); });
    return () => controller.abort();
  }, [path, showingAlerts]);

  const segments = path.split("/").slice(2);
  return (
    <div className="me-admin" data-compact={compact}>
      <aside className="hidden lg:block"><Sidebar compact={compact}/></aside>
      <dialog ref={drawer} aria-label="Admin menu" className="me-drawer"
        onClick={e => { if (e.target === e.currentTarget) drawer.current?.close(); }}>
        <Sidebar compact={false} close={() => drawer.current?.close()}/>
      </dialog>
      <div className="min-w-0">
        <header className="me-bar">
          <button className="lg:hidden" aria-label="Open navigation" onClick={() => drawer.current?.showModal()}><Menu size={19}/></button>
          <button className="hidden lg:block" aria-label="Toggle sidebar" aria-expanded={!compact}
            onClick={() => {
              setCompact(!compact);
              try {
                localStorage.setItem("admin-compact", String(!compact));
              } catch { /* Keep the preference for this session. */ }
            }}>
            <PanelLeft size={18}/>
          </button>
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-sm">
            {segments.map((part, i) => {
              const href = "/admin/" + segments.slice(0, i + 1).join("/");
              const label = pages.find(p => p.href === href)?.label ?? (part.length > 24 ? part.slice(0,8) : part.replaceAll("-", " "));
              return i === segments.length - 1
                ? <span key={href} aria-current="page" className="truncate capitalize">{label}</span>
                : <Link key={href} href={href} className="hidden shrink-0 items-center gap-2 text-muted hover:text-white sm:flex">{label}<ChevronRight size={14}/></Link>;
            })}
          </nav>
          <div className="relative ml-auto flex items-center gap-2" ref={tools}>
            <button aria-label="Search admin" onClick={() => setPanel("search")} className="flex items-center gap-3 sm:border sm:border-border sm:bg-obsidian">
              <Search size={16}/><span className="hidden text-sm sm:block">Search</span><kbd className="ml-8 hidden text-xs sm:block">⌘ K</kbd>
            </button>
            <button aria-label="Notifications" aria-expanded={showingAlerts} className="relative" onClick={() => setPanel(showingAlerts ? null : "alerts")}>
              <Bell size={18}/>{alerts && alerts.orders + alerts.messages > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-redline"/>}
            </button>
            <button aria-label="Admin profile" aria-expanded={panel === "profile"} className="h-9 w-9 border border-border bg-carbon text-sm font-bold uppercase"
              onClick={() => setPanel(panel === "profile" ? null : "profile")}>{email?.[0] ?? "A"}</button>
            {panel === "profile" && <div className="me-popup">
              <strong>Administrator</strong><p className="mb-3 break-all text-muted">{email}</p>
              <Link href="/">View store</Link><SignOutButton/>
            </div>}
            {showingAlerts && <div className="me-popup">
              <strong>Notifications</strong>
              {alerts ? <>
                <Link href="/admin/orders?status=attention" onClick={close}>Orders needing attention <b>{alerts.orders}</b></Link>
                <Link href="/admin/messages?status=new" onClick={close}>New messages <b>{alerts.messages}</b></Link>
              </> : <p>{alerts === null ? "Unable to load notifications" : "Loading…"}</p>}
            </div>}
          </div>
        </header>
        {children}
      </div>
      <Modal open={panel === "search"} title="Search admin" onClose={close}><SearchBox close={close}/></Modal>
    </div>
  );
}
