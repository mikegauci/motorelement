export type SearchParams = Record<string, string | string[] | undefined>;

export interface ListSort {
  column: string;
  ascending: boolean;
}

export interface ListParams<F extends string = string> {
  page: number;
  pageSize: number;
  from: number;
  to: number;
  q: string;
  sort: ListSort;
  filters: Partial<Record<F, string>>;
}

export interface ListResult<T> {
  rows: T[];
  total: number;
}

interface ListOptions<F extends string> {
  pageSize?: number;
  sortable: readonly string[];
  defaultSort: ListSort;
  filters?: Partial<Record<F, readonly string[]>>;
}

const MAX_PAGE_SIZE = 100;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export function parseListParams<F extends string = never>(
  searchParams: SearchParams,
  options: ListOptions<F>
): ListParams<F> {
  const defaultSize = options.pageSize ?? 25;
  const requestedSize = Number(first(searchParams.size));
  const pageSize =
    Number.isInteger(requestedSize) && requestedSize > 0
      ? Math.min(requestedSize, MAX_PAGE_SIZE)
      : defaultSize;

  const requestedPage = Number(first(searchParams.page));
  const page =
    Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  const q = (first(searchParams.q) ?? "").trim().slice(0, 100);

  const [sortColumn, sortDirection] = (first(searchParams.sort) ?? "").split(".");
  const sort = options.sortable.includes(sortColumn)
    ? { column: sortColumn, ascending: sortDirection === "asc" }
    : options.defaultSort;

  const filters: Partial<Record<F, string>> = {};
  for (const key of Object.keys(options.filters ?? {}) as F[]) {
    const value = first(searchParams[key]);
    const allowed = options.filters?.[key];
    if (value && allowed?.includes(value)) filters[key] = value;
  }

  const from = (page - 1) * pageSize;
  return { page, pageSize, from, to: from + pageSize - 1, q, sort, filters };
}

export function orIlike(columns: readonly string[], q: string) {
  const term = q.replace(/[,()"\\%*]/g, " ").trim();
  if (!term) return null;
  return columns.map((column) => `${column}.ilike.%${term}%`).join(",");
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string) {
  return UUID_PATTERN.test(value);
}

export function buildListHref(
  pathname: string,
  current: SearchParams,
  updates: Record<string, string | number | null | undefined>
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(current)) {
    const single = first(value);
    if (single) params.set(key, single);
  }
  for (const [key, value] of Object.entries(updates)) {
    if (value === null || value === undefined || value === "") params.delete(key);
    else params.set(key, String(value));
  }
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}
