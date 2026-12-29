"use client";

import { useHydrated } from "@/hooks/useHydrated";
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
  ] },
  { title: "Marketing", items: [
    { label: "Discounts", href: "/admin/discounts", icon: Tags },
    { label: "Offers", href: "/admin/offers", icon: BadgePercent },
    { label: "Gift cards", href: "/admin/gift-cards", icon: Gift },
    { label: "Referrals", href: "/admin/referrals", icon: HeartHandshake },
    { label: "Gift reminders", href: "/admin/gift-reminders", icon: CalendarHeart },
  ] },
  { title: "Creative", items: [
    { label: "Studio", href: "/admin/studio", icon: WandSparkles },
    { label: "Generations", href: "/admin/generations", icon: Sparkles },
    { label: "Car library", href: "/admin/car-library", icon: CarFront },
  ] },
  { title: "Communications", items: [
    { label: "Messages", href: "/admin/messages", icon: MessagesSquare },
    { label: "Emails", href: "/admin/emails", icon: Mail },
  ] },
  { title: "Community", items: [
    { label: "Creators", href: "/admin/creators", icon: Megaphone },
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
  { title: "Settings", items: [
    { label: "Security", href: "/admin/security", icon: Shield },
  ] },
];
const pages = groups.flatMap(g => g.items.flatMap(item =>
  [item, ...(item.links ?? []).filter(l => l.href !== item.href)]
));
const endpoint = "/api/admin/navigation";

function Sidebar({ compact, close, alerts, expand }: {
  compact: boolean; close?: () => void; alerts?: Alerts | null; expand?: () => void;
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const path = usePathname();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [previousPath, setPreviousPath] = useState(path);
  if (previousPath !== path) {
    setPreviousPath(path);
    const parent = pages.find(p => path.startsWith(p.href + "/") || path === p.href);
    const group = groups.find(g => g.items.some(i => i.href === parent?.href));
    if (group) setCollapsed(prev => ({ ...prev, [group.title]: false }));
    if (parent) setExpanded(prev => ({ ...prev, [parent.href]: true }));
  }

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
            {!compact && <button aria-expanded={!collapsed[group.title]}
              onClick={() => setCollapsed(prev => ({ ...prev, [group.title]: !prev[group.title] }))}>
              {group.title}<ChevronDown size={13} className={collapsed[group.title] ? "-rotate-90" : ""}/>
            </button>}
            {(compact || !collapsed[group.title]) && group.items.map(({ label, href, icon: Icon, links }) => {
              const active = path === href || path.startsWith(href + "/");
              const count = href === "/admin/orders" ? alerts?.orders : href === "/admin/messages" ? alerts?.messages : 0;
              const open = (expanded[href] ?? active) && !compact;
              return (
                <div key={href}>
                  <div className="me-row" data-active={active}>
                    <Link href={href} onClick={compact && links ? event => {
                      if (event.ctrlKey || event.metaKey || event.shiftKey) return;
                      event.preventDefault();
                      expand?.();
                      setCollapsed(prev => ({ ...prev, [group.title]: false }));
                      setExpanded(prev => ({ ...prev, [href]: true }));
                    } : close} title={compact && links ? "Expand " + label : label}
                      aria-label={count ? label + " · " + count + " needing attention" : label}
                      aria-current={active && (!links || !open) ? "page" : undefined}>
                      <Icon size={17}/>{!compact && label}
                      {!!count && !compact && <span className="ml-auto rounded-full bg-redline/15 px-2 text-xs leading-5 text-red-300">{count}</span>}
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

const shortcuts = [
  { href: "/admin/products/new", label: "Add product" },
  { href: "/admin/orders?status=attention", label: "Orders needing attention" },
  { href: "/admin/messages?status=new", label: "New messages" },
];

function SearchBox({ close, recent, remember }: {
  close: () => void; recent: Destination[]; remember: (record: Destination) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<Destination[]>([]);
  const [status, setStatus] = useState("");
  const q = term.trim();
  useEffect(() => {
    if (q.length < 2) return;
    const controller = new AbortController();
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
  const matches = [...shortcuts, ...pages].filter(p => p.label.toLowerCase().includes(q.toLowerCase()));
  const history = q ? [] : recent;
  const rows = [...history, ...matches.filter(m => !history.some(r => r.href === m.href)), ...results];
  const active = Math.min(index, rows.length - 1);
  return <>
    <input data-initial-focus type="search" role="combobox" aria-controls="admin-results"
      aria-expanded="true" aria-autocomplete="list" aria-activedescendant={active >= 0 ? "result-" + active : undefined}
      aria-label="Search admin" placeholder="Search pages, orders, customers, products, messages"
      className="w-full border border-border bg-carbon p-3 text-sm" maxLength={100}
      value={term} onChange={e => {
        const next = e.target.value;
        setTerm(next);
        setIndex(0);
        list.current?.scrollTo(0, 0);
        if (next.trim() === q) return;
        setResults([]);
        setStatus(next.trim().length < 2 ? "": "Searching…");
      }}
      onKeyDown={e => {
        if (!rows.length || e.nativeEvent.isComposing) return;
        if (e.key === "Enter") {
          e.preventDefault();
          list.current?.querySelector<HTMLAnchorElement>("#result-" + active)?.click();
        } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          const next = (active + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length;
          setIndex(next);
          list.current?.querySelector("#result-" + next)?.scrollIntoView({ block: "nearest" });
        }
      }}/>
    <div ref={list} className="mt-3 max-h-[50dvh] overflow-y-auto">
      <div role="listbox" id="admin-results" aria-label="Admin results">
        {rows.map((r, i) => <Link id={"result-" + i} role="option" aria-selected={active === i}
          className="block break-words rounded-md p-2 text-sm hover:bg-carbon aria-selected:bg-white/10"
          key={r.href} href={r.href} onClick={() => { remember(r); close(); }}>
          {i < history.length && <span className="mr-2 text-xs text-muted">Recent</span>}{r.label}
        </Link>)}
      </div>
      <p role="status" className="text-sm text-muted">{status}</p>
    </div>
  </>;
}

type Alerts = { orders: number; messages: number };

export function AdminNav({ email, children }: { email?: string; children: ReactNode }) {
  const path = usePathname();
  const [recent, setRecent] = useState<Destination[]>([]);
  function remember(record: Destination) {
    setRecent(prev => [record, ...prev.filter(r => r.href !== record.href)].slice(0, 5));
  }
  const hydrated = useHydrated();
  const [preference, setCompact] = useState(() => {
    try { return typeof window !== "undefined" && localStorage.getItem("admin-compact") === "true"; }
    catch { return false; }
  });
  const compact = hydrated && preference;
  const [panel, setPanel] = useState<"search" | "alerts" | "profile" | null>(null);
  const [alerts, setAlerts] = useState<Alerts | null | undefined>();
  const drawer = useRef<HTMLDialogElement>(null);
  const tools = useRef<HTMLDivElement>(null);
  const close = () => setPanel(null);
  useEffect(() => {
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
  const [panelPath, setPanelPath] = useState(path);
  if (path !== panelPath) {
    setPanelPath(path);
    const match = /^\/admin\/(orders|customers|products|messages)\/([a-f0-9-]{36})$/i.exec(path);
    if (match) {
      const label = pages.find(p => p.href === "/admin/" + match[1])?.label;
      remember(recent.find(r => r.href === path) ?? { href: path, label: label + " · " + match[2].slice(0, 8) });
    }
    setPanel(null);
  }
  useEffect(() => { drawer.current?.close(); }, [path]);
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
      <aside className="hidden lg:block"><Sidebar compact={compact} alerts={alerts} expand={() => {
        setCompact(false);
        try { localStorage.setItem("admin-compact", "false"); } catch { /* Optional preference. */ }
      }}/></aside>
      <dialog ref={drawer} aria-label="Admin menu" className="me-drawer"
        onClick={e => { if (e.target === e.currentTarget) drawer.current?.close(); }}>
        <Sidebar compact={false} alerts={alerts} close={() => drawer.current?.close()}/>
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
      <Modal open={panel === "search"} title="Search admin" onClose={close}><SearchBox close={close} recent={recent} remember={remember}/></Modal>
    </div>
  );
}
