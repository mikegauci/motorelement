"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useHydrated } from "@/hooks/useHydrated";
import { useState } from "react";
import { Bookmark, X } from "lucide-react";
import { toast } from "sonner";
import { buttonClass, inputClass } from "../ui/classes";

const defaults = ["", "status=attention", "status=fulfillment_failed", "items=designer"];
const labels: Record<string, string> = {
  "": "All orders", "status=attention": "Needs attention",
  "status=fulfillment_failed": "Failed fulfillment", "items=designer": "Designer",
  "channel=direct": "Web + manual", "payment=paid": "Payment received",
};
const storageKey = "admin-order-views";

function viewQuery(params: Pick<URLSearchParams, "get">) {
  const view = new URLSearchParams();
  // Never persist free-text searches, which may contain customer details.
  for (const key of ["status", "items", "channel", "payment", "from", "to", "sort"]) {
    const value = params.get(key);
    if (value) view.set(key, value);
  }
  return view.toString();
}

function viewLabel(query: string) {
  return labels[query] ?? Array.from(new URLSearchParams(query), ([key, value]) =>
    labels[key + "=" + value] ?? (["from", "to"].includes(key) ? key + " " : "") + value.replace(/[_.]/g, " ")
  ).join(" · ");
}

export function OrderViews() {
  const router = useRouter();
  const params = useSearchParams();
  const current = viewQuery(params);
  const hydrated = useHydrated();
  const [stored, setSaved] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const items: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
      if (Array.isArray(items)) return items.filter(q => typeof q === "string" && q && viewQuery(new URLSearchParams(q)) === q);
    } catch { /* Saved views are optional. */ }
    return [];
  });
  const saved = hydrated ? stored : [];
  function update(views: string[]) {
    setSaved(views);
    try { localStorage.setItem(storageKey, JSON.stringify(views)); }
    catch { toast.info("Views are only available until you leave this page."); }
  }
  const views = [...defaults, ...saved];
  const href = (query: string) => "/admin/orders" + (query ? "?" + query : "");
  const selected = views.includes(current) && !params.get("q") ? current : "custom";
  return (
    <nav aria-label="Order views" className="mb-3 flex items-center gap-2 sm:flex-wrap">
      <select aria-label="Order view" className={inputClass + " min-w-0 sm:hidden"} value={selected}
        onChange={event => router.push(href(event.target.value), { scroll: false })}>
        {selected === "custom" && <option value="custom" disabled>Custom view</option>}
        {views.map(query => <option key={query} value={query}>{viewLabel(query)}</option>)}
      </select>
      {saved.includes(selected) && <button className="p-2 text-muted sm:hidden" aria-label="Remove saved view"
        onClick={() => update(saved.filter(item => item !== selected))}><X size={18}/></button>}
      {views.map(query => (
        <span key={query} className="hidden max-w-full items-center sm:inline-flex">
          <Link href={href(query)} scroll={false}
            aria-current={selected === query ? "page" : undefined}
            className={buttonClass.ghost + " h-auto min-h-9 break-words py-1 capitalize aria-[current=page]:bg-white/10 aria-[current=page]:text-white"}>
            {viewLabel(query)}
          </Link>
          {saved.includes(query) && <button className="p-2 text-muted hover:text-white" aria-label={"Remove " + viewLabel(query)}
            onClick={() => update(saved.filter(item => item !== query))}><X size={15}/></button>}
        </span>
      ))}
      {!views.includes(current) && <button className={buttonClass.ghost + " shrink-0"} onClick={() => update([...saved, current])}>
        <Bookmark size={14}/>Save filters
      </button>}
    </nav>
  );
}
