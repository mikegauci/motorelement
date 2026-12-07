import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buildListHref, type SearchParams } from "@/lib/admin/list";
import { buttonClass } from "./classes";

export function Pagination({
  page,
  pageSize,
  total,
  pathname,
  searchParams,
}: {
  page: number;
  pageSize: number;
  total: number;
  pathname: string;
  searchParams: SearchParams;
}) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);
  const href = (target: number) =>
    buildListHref(pathname, searchParams, { page: target > 1 ? target : null });

  return (
    <nav
      aria-label="Pagination"
      className="mt-6 flex flex-wrap items-center justify-between gap-3"
    >
      <p className="font-mono text-xs text-muted">
        {start}–{end} of {total}
      </p>
      <div className="flex items-center gap-2">
        <PageLink href={href(page - 1)} disabled={page <= 1} label="Previous page">
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </PageLink>
        <span className="font-mono text-xs text-muted">
          {Math.min(page, pageCount)} / {pageCount}
        </span>
        <PageLink
          href={href(page + 1)}
          disabled={page >= pageCount}
          label="Next page"
        >
          <ChevronRight className="h-4 w-4" aria-hidden />
        </PageLink>
      </div>
    </nav>
  );
}

function PageLink({
  href,
  disabled,
  label,
  children,
}: {
  href: string;
  disabled: boolean;
  label: string;
  children: React.ReactNode;
}) {
  if (disabled) {
    return (
      <span aria-disabled className={`${buttonClass.ghost} pointer-events-none opacity-40`}>
        {children}
        <span className="sr-only">{label}</span>
      </span>
    );
  }
  return (
    <Link href={href} className={buttonClass.ghost} aria-label={label}>
      {children}
    </Link>
  );
}
