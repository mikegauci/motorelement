import { MobileSort } from "./ListControls";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import {
  buildListHref,
  type ListSort,
  type SearchParams,
} from "@/lib/admin/list";

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  sortKey?: string;
  align?: "left" | "right";
  className?: string;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  pathname,
  searchParams,
  sort,
  emptyMessage = "Nothing here yet.",
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  pathname: string;
  searchParams: SearchParams;
  sort?: ListSort;
  emptyMessage?: string;
}) {
  if (rows.length === 0) {
    return (
      <div className="border border-dashed border-border px-6 py-12 text-center font-body text-sm text-muted">
        {emptyMessage}
        {Object.keys(searchParams).some(key => searchParams[key] && key !== "sort" && key !== "size") && (
          <Link className="ml-2 text-white underline underline-offset-4" href={pathname}>Reset list</Link>
        )}
      </div>
    );
  }

  const options = columns.flatMap(({ sortKey, header }) => sortKey ? ["desc", "asc"].map(direction => ({
    label: header + (direction === "asc" ? " · Ascending" : " · Descending"),
    href: buildListHref(pathname, searchParams, { sort: sortKey + "." + direction, page: null }),
    active: sort?.column === sortKey && sort.ascending === (direction === "asc"),
  })) : []);

  return (
    <>
      {options.length > 0 && <MobileSort options={options} current={options.find(o => o.active)?.href ?? ""} />}
      <div className="me-table overflow-x-auto border border-border bg-obsidian">
        <table className="w-full min-w-[640px] text-left">
          <thead>
            <tr className="border-b border-border">
              {columns.map((column) => {
                const alignClass = column.align === "right" ? "text-right" : "";
                const active = sort && column.sortKey === sort.column;
                const nextDirection = active && !sort.ascending ? "asc" : "desc";
                const Icon = active ? (sort.ascending ? ArrowUp : ArrowDown) : ArrowUpDown;
                return (
                  <th
                    key={column.key}
                    scope="col"
                    aria-sort={
                      active ? (sort.ascending ? "ascending" : "descending") : undefined
                    }
                    className={`whitespace-nowrap px-4 pb-3 font-sub text-xs font-bold uppercase tracking-widest text-muted first:pl-4 sm:first:pl-0 ${alignClass}`}
                  >
                    {column.sortKey ? (
                      <Link
                        href={buildListHref(pathname, searchParams, {
                          sort: `${column.sortKey}.${nextDirection}`,
                          page: null,
                        })}
                        className={`inline-flex items-center gap-1 transition-colors hover:text-white ${active ? "text-white" : ""}`}
                      >
                        {column.header}
                        <Icon className="h-3 w-3" aria-hidden />
                      </Link>
                    ) : (
                      column.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={rowKey(row)}
                className="border-b border-border/50 transition-colors hover:bg-white/[0.02]"
              >
                {columns.map((column) => (
                  <td
                    key={column.key}
                    data-label={column.header}
                    className={`px-4 py-4 align-middle font-body text-sm text-white first:pl-4 sm:first:pl-0 ${column.align === "right" ? "text-right" : ""} ${column.className ?? ""}`}
                  >
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
