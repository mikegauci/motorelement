"use client";

import Link from "next/link";
import { createContext, useContext, useState, type ReactNode } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { buttonClass } from "./classes";
import { CopyButton } from "./ListControls";

type Queue = { path: string; query: string; ids: string[] };
const Navigation = createContext<{
  queue?: Queue;
  remember: (queue: Queue) => void;
}>({ remember: () => {} });

export function RecordNavigation({ children }: { children: ReactNode }) {
  const [queue, remember] = useState<Queue>();
  return <Navigation.Provider value={{ queue, remember }}>{children}</Navigation.Provider>;
}

const Page = createContext<{
  list: Queue;
  selected: string[];
  toggle: (id: string) => void;
} | null>(null);

export function RecordList({ children, list }: { children: ReactNode; list: Queue }) {
  const [selected, setSelected] = useState<string[]>([]);
  const toggle = (id: string) => setSelected(ids => ids.includes(id) ? ids.filter(i => i !== id) : [...ids, id]);
  const orders = list.path === "/admin/orders";
  return (
    <Page.Provider value={{ list, selected, toggle }}>
      {orders && list.ids.length > 0 && (
        <div className="mb-2 flex flex-wrap items-center gap-3 text-sm text-muted">
          <label className="flex min-h-10 items-center gap-2">
            <input type="checkbox" checked={selected.length === list.ids.length}
              onChange={event => setSelected(event.target.checked ? list.ids : [])} />
            Select page
          </label>
          {selected.length > 0 && <>
            <span>{selected.length} selected</span>
            <span>Copy IDs<CopyButton value={selected.join("\n")} label="order IDs" /></span>
            <button type="button" className={buttonClass.ghost} onClick={() => setSelected([])}>Deselect</button>
          </>}
        </div>
      )}
      {children}
    </Page.Provider>
  );
}

export function RecordLink({ id, label, children, className }: {
  id: string; label?: string; children: ReactNode; className: string;
}) {
  const { remember } = useContext(Navigation);
  const { list, selected, toggle } = useContext(Page)!;
  return <>
    {label && <input className="mr-3" type="checkbox" aria-label={`Select ${label}`}
      checked={selected.includes(id)} onChange={() => toggle(id)} />}
    <Link href={list.path + "/" + id + list.query} onNavigate={() => remember(list)} className={className}>
      {children}
    </Link>
  </>;
}

export function RecordActions({ path, id, query, label }: {
  path: string; id: string; query: string; label: string;
}) {
  const { queue } = useContext(Navigation);
  const ids = queue?.path === path && queue.query === query ? queue.ids : [];
  const index = ids.indexOf(id);
  const link = (position: number) => path + "/" + ids[position] + query;
  return <>
    <Link href={path + query} className={buttonClass.secondary}><ArrowLeft size={16}/>{label}</Link>
    {index >= 0 && ids.length > 1 && (
      <nav className="flex items-center gap-2 text-xs text-muted" aria-label="Records on this page">
        {index > 0 && <Link aria-label="Previous record" className={buttonClass.ghost} href={link(index - 1)}><ChevronLeft size={16}/></Link>}
        {index + 1} / {ids.length}
        {index < ids.length - 1 && <Link aria-label="Next record" className={buttonClass.ghost} href={link(index + 1)}><ChevronRight size={16}/></Link>}
      </nav>
    )}
  </>;
}
