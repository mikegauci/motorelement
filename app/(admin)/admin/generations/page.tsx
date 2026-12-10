import Image from "next/image";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { buildListHref, parseListParams, type SearchParams } from "@/lib/admin/list";
import {
  GENERATION_KINDS,
  GENERATION_SORTABLE,
  listGenerations,
  type Generation,
  type GenerationKind,
} from "@/lib/supabase/queries/generations";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { Pagination } from "@/components/admin/ui/Pagination";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { CAR_ERA_LABELS, CAR_ORIGIN_LABELS } from "@/lib/shop/recommendations";

const PATHNAME = "/admin/generations";

const KIND_LABELS: Record<GenerationKind, string> = {
  car: "Cars",
  background: "Backgrounds",
};

const ORDERED_FILTERS = [
  { value: null, label: "All" },
  { value: "yes", label: "Ordered" },
  { value: "no", label: "Not ordered" },
] as const;

function formatBytes(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

function shortModel(model: string | null) {
  if (!model) return "Unknown model";
  return model.replace(/^fal-ai\//, "");
}

function GenerationTile({ generation }: { generation: Generation }) {
  return (
    <li className="flex flex-col border border-border bg-obsidian">
      <a
        href={generation.imageUrl}
        target="_blank"
        rel="noreferrer"
        className="relative block aspect-square bg-[repeating-conic-gradient(#1f1f1f_0%_25%,#161616_0%_50%)] bg-[length:16px_16px]"
      >
        <Image
          src={generation.imageUrl}
          alt={`Generated ${generation.kind} ${generation.id.slice(0, 8)}`}
          fill
          sizes="(min-width: 1280px) 220px, (min-width: 640px) 30vw, 45vw"
          className="object-contain"
        />
      </a>
      <div className="flex flex-1 flex-col gap-2 p-3">
        <p className="font-mono text-[11px] text-muted">
          {new Date(generation.createdAt).toLocaleString()}
        </p>
        <p className="truncate font-body text-xs text-white" title={generation.model ?? undefined}>
          {shortModel(generation.model)} · {formatBytes(generation.bytes)}
        </p>
        {generation.tags && (
          <p className="font-body text-xs text-muted">
            {CAR_ORIGIN_LABELS[generation.tags.origin]} · {CAR_ERA_LABELS[generation.tags.era]}
            {generation.tags.bodyColor ? ` · ${generation.tags.bodyColor}` : ""}
          </p>
        )}
        {generation.orders.length > 0 ? (
          <ul className="flex flex-wrap gap-1.5">
            {generation.orders.map((order) => (
              <li key={order.itemId}>
                <Link href={`/admin/orders?q=${order.orderId}`}>
                  <StatusBadge tone={order.status === "pending" ? "warning" : "success"}>
                    Order {order.orderId.slice(0, 8)}
                  </StatusBadge>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          generation.kind === "car" && <StatusBadge>Not ordered</StatusBadge>
        )}
      </div>
    </li>
  );
}

export default async function AdminGenerationsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  await requireAdmin();
  const params = parseListParams(searchParams, {
    pageSize: 24,
    sortable: GENERATION_SORTABLE,
    defaultSort: { column: "created_at", ascending: false },
    filters: { kind: GENERATION_KINDS, ordered: ["yes", "no"] },
  });
  const kind = (params.filters.kind ?? "car") as GenerationKind;
  const { data, error } = await listGenerations(kind, params);

  const tabClass = (active: boolean) =>
    `border px-3 py-2 font-sub text-xs font-bold uppercase tracking-widest transition-colors ${
      active ? "border-ignition text-white" : "border-border text-muted hover:text-white"
    }`;

  return (
    <AdminPage
      title="Generations"
      description={
        data
          ? `${data.total} ${KIND_LABELS[kind].toLowerCase()}. Order links cover orders placed after PR 15.`
          : undefined
      }
    >
      <div className="mb-6 flex flex-wrap items-center gap-2">
        {GENERATION_KINDS.map((value) => (
          <Link
            key={value}
            href={buildListHref(PATHNAME, {}, { kind: value === "car" ? null : value })}
            aria-current={kind === value ? "page" : undefined}
            className={tabClass(kind === value)}
          >
            {KIND_LABELS[value]}
          </Link>
        ))}
        {kind === "car" && (
          <span className="ml-auto flex flex-wrap gap-2">
            {ORDERED_FILTERS.map((filter) => (
              <Link
                key={filter.label}
                href={buildListHref(PATHNAME, searchParams, { ordered: filter.value, page: null })}
                aria-current={(params.filters.ordered ?? null) === filter.value ? "page" : undefined}
                className={tabClass((params.filters.ordered ?? null) === filter.value)}
              >
                {filter.label}
              </Link>
            ))}
          </span>
        )}
      </div>
      {error && <AdminError message={error} />}
      {data && data.rows.length === 0 && (
        <p className="font-body text-sm text-muted">No generations match.</p>
      )}
      {data && data.rows.length > 0 && (
        <>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {data.rows.map((generation) => (
              <GenerationTile key={generation.id} generation={generation} />
            ))}
          </ul>
          <Pagination
            page={params.page}
            pageSize={params.pageSize}
            total={data.total}
            pathname={PATHNAME}
            searchParams={searchParams}
          />
        </>
      )}
    </AdminPage>
  );
}
