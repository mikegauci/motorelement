import Image from "next/image";
import { requireAdmin } from "@/lib/auth/admin";
import { parseListParams, type SearchParams } from "@/lib/admin/list";
import {
  CAR_PHOTO_FLAGS,
  CAR_PHOTO_PERMISSIONS,
  type CarPhoto,
  type CarPhotoPermission,
} from "@/lib/carLibrary/options";
import { listCarMakes, listCarPhotos } from "@/lib/supabase/queries/carLibrary";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { ListToolbar } from "@/components/admin/ui/ListToolbar";
import { Pagination } from "@/components/admin/ui/Pagination";
import { StatusBadge, type BadgeTone } from "@/components/admin/ui/StatusBadge";
import { CarPhotoActions } from "@/components/admin/carLibrary/CarPhotoActions";
import { CarPhotoUpload } from "@/components/admin/carLibrary/CarPhotoUpload";

const PATHNAME = "/admin/car-library";

const PERMISSION_TONES: Record<CarPhotoPermission, BadgeTone> = {
  needs_permission: "warning",
  approved: "success",
  do_not_use: "danger",
};

function CarPhotoTile({ photo }: { photo: CarPhoto }) {
  const permission = CAR_PHOTO_PERMISSIONS.find(({ value }) => value === photo.permission);
  return (
    <li className="flex flex-col border border-border bg-obsidian">
      <a
        href={photo.viewUrl ?? undefined}
        target="_blank"
        rel="noreferrer"
        className="relative block aspect-[4/3] bg-carbon"
      >
        {photo.thumbUrl && (
          <Image
            src={photo.thumbUrl}
            alt={[photo.color, photo.title].filter(Boolean).join(" ")}
            fill
            sizes="(min-width: 1280px) 25vw, (min-width: 640px) 33vw, 100vw"
            unoptimized
            className="object-cover"
          />
        )}
      </a>
      <div className="flex flex-1 flex-col gap-2 p-3">
        <p className="font-body text-sm text-white">{photo.title}</p>
        <p className="font-body text-xs text-muted">
          {[photo.year, photo.color].filter(Boolean).join(" · ") || "No details yet"}
        </p>
        <p className="font-mono text-[11px] text-muted">
          {photo.width} × {photo.height}
        </p>
        <div className="flex flex-wrap gap-1.5">
          <StatusBadge tone={PERMISSION_TONES[photo.permission]}>{permission?.label}</StatusBadge>
          {photo.hasVisiblePlate && <StatusBadge tone="attention">Plate</StatusBadge>}
          {photo.hasWatermark && <StatusBadge tone="attention">Watermark</StatusBadge>}
        </div>
        {photo.notes && <p className="font-body text-xs text-muted">{photo.notes}</p>}
        <CarPhotoActions photo={photo} />
      </div>
    </li>
  );
}

export default async function AdminCarLibraryPage({
  searchParams: pendingSearchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const searchParams = await pendingSearchParams;
  await requireAdmin();
  const makes = await listCarMakes();
  const params = parseListParams(searchParams, {
    pageSize: 24,
    sortable: ["created_at", "title"],
    defaultSort: { column: "created_at", ascending: false },
    filters: {
      make: makes,
      permission: CAR_PHOTO_PERMISSIONS.map(({ value }) => value),
      flag: CAR_PHOTO_FLAGS.map(({ value }) => value),
    },
  });
  const { data, error } = await listCarPhotos(params);

  return (
    <AdminPage
      title="Car library"
      description="Private source photos for mockups and illustrations. Check permission, plates and watermarks before publishing anything made from them."
      actions={<CarPhotoUpload />}
    >
      <ListToolbar
        searchPlaceholder="Search car, colour or notes"
        filters={[
          { key: "make", label: "Makes", options: makes.map((make) => ({ value: make, label: make })) },
          { key: "permission", label: "Permissions", options: [...CAR_PHOTO_PERMISSIONS] },
          { key: "flag", label: "Flags", options: [...CAR_PHOTO_FLAGS] },
        ]}
      />
      {error && <AdminError message={error} />}
      {data && data.rows.length === 0 && (
        <p className="font-body text-sm text-muted">No car photos match.</p>
      )}
      {data && data.rows.length > 0 && (
        <>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {data.rows.map((photo) => (
              <CarPhotoTile key={photo.id} photo={photo} />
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
