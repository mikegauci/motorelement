"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Loader2, Search, X } from "lucide-react";
import { buttonClass, inputClass } from "./classes";

interface ToolbarFilter {
  key: string;
  label: string;
  options: { value: string; label: string }[];
}

export function ListToolbar({
  searchPlaceholder = "Search",
  filters = [],
  dateRange = false,
  blockedQuery,
}: {
  searchPlaceholder?: string;
  filters?: ToolbarFilter[];
  dateRange?: boolean;
  blockedQuery?: { pattern: string; message: string };
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState(searchParams.get("q") ?? "");
  const lastPushed = useRef(searchParams.get("q") ?? "");
  const urlQuery = searchParams.get("q") ?? "";
  useEffect(() => {
    if (urlQuery !== lastPushed.current) {
      lastPushed.current = urlQuery;
      setQuery(urlQuery);
    }
  }, [urlQuery]);
  const blocked = blockedQuery ? new RegExp(blockedQuery.pattern, "i").test(query.trim()) : false;

  const navigate = (updates: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(updates)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    params.delete("page");
    const next = params.toString();
    startTransition(() => {
      router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false });
    });
  };

  useEffect(() => {
    const trimmed = query.trim();
    if (blocked || trimmed === lastPushed.current) return;
    const timer = setTimeout(() => {
      lastPushed.current = trimmed;
      navigate({ q: trimmed || null });
    }, 300);
    return () => clearTimeout(timer);
  });

  const dateKeys = dateRange ? ["from", "to"] : [];
  const [showFilters, setShowFilters] = useState(false);
  const collapsible = filters.length + dateKeys.length > 2;
  const activeFilters = [...filters.map(f => f.key), ...dateKeys].filter(key => searchParams.get(key));
  const hasActive =
    Boolean(searchParams.get("q")) ||
    activeFilters.length > 0;

  return (
    <div className="mb-4 grid grid-cols-2 gap-3 border border-border bg-obsidian p-3 sm:flex sm:flex-row sm:flex-wrap sm:items-center">
      <label className="relative col-span-2 flex-1 sm:min-w-[240px] sm:max-w-sm">
        <span className="sr-only">{searchPlaceholder}</span>
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
          aria-hidden
        />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={searchPlaceholder}
          className={`${inputClass} pl-9`}
        />
      </label>
      {collapsible && (
        <button type="button" className={buttonClass.ghost + " sm:hidden"} aria-expanded={showFilters}
          onClick={() => setShowFilters(open => !open)}>
          {showFilters ? "Hide filters" : "Filters"}{activeFilters.length > 0 && " (" + activeFilters.length + ")"}
        </button>
      )}
      <div className={collapsible && !showFilters ? "hidden sm:contents" : "contents"}>
        {filters.map((filter) => (
          <label key={filter.key} className="sm:w-48">
            <span className="sr-only">{filter.label}</span>
            <select
              value={searchParams.get(filter.key) ?? ""}
              onChange={(event) => navigate({ [filter.key]: event.target.value || null })}
              className={inputClass}
            >
              <option value="">All {filter.label.toLowerCase()}</option>
              {filter.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        ))}
        {dateRange &&
          (["from", "to"] as const).map((key) => (
            <label key={key} className="col-span-2 flex items-center gap-2 sm:w-48">
              <span className="w-10 shrink-0 font-sub text-xs font-bold uppercase tracking-widest text-muted">
                {key}
              </span>
              <input
                type="date"
                value={searchParams.get(key) ?? ""}
                onChange={(event) => navigate({ [key]: event.target.value || null })}
                className={`${inputClass} min-w-0 [color-scheme:dark]`}
              />
            </label>
          ))}
      </div>
      {hasActive && (
        <button
          type="button"
          onClick={() => {
            setQuery("");
            lastPushed.current = "";
            navigate(
              Object.fromEntries([
                ["q", null],
                ...filters.map((filter) => [filter.key, null]),
                ...dateKeys.map((key) => [key, null]),
              ])
            );
          }}
          className={`${buttonClass.ghost} h-10 self-start sm:self-auto`}
        >
          <X className="h-3.5 w-3.5" aria-hidden />
          Clear
        </button>
      )}
      {blocked && (
        <p role="status" className="col-span-2 font-body text-sm text-muted">
          {blockedQuery?.message}
        </p>
      )}
      {pending && (
        <Loader2 className="h-4 w-4 animate-spin text-muted" aria-label="Loading" />
      )}
    </div>
  );
}
