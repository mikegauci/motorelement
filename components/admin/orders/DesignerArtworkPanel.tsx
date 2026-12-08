"use client";

import { useRef, useState, type ChangeEvent } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { CheckCircle2, ImagePlus, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase/client";
import {
  approveDesignerArtworkAction,
  prepareDesignerUploadAction,
  setDesignerArtworkAction,
} from "@/app/(admin)/admin/orders/actions";
import {
  getBlankMockupImage,
  getMockupPrintZone,
} from "@/components/shop/customizer/constants";
import { formatDate } from "@/components/admin/orders/format";
import { ConfirmDialog } from "@/components/admin/ui/ConfirmDialog";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { useAdminAction } from "@/components/admin/ui/useAdminAction";
import { buttonClass, labelClass } from "@/components/admin/ui/classes";

const MAX_BYTES = 50 * 1024 * 1024;

type Side = "front" | "back";

export interface DesignerItemView {
  id: string;
  title: string;
  productType: string | null;
  color: string | null;
  size: string;
  artworkSide: Side;
  frontArtworkUrl: string | null;
  backArtworkUrl: string | null;
  approvedAt: string | null;
  approvedBy: string | null;
}

export function DesignerArtworkPanel({
  orderId,
  items,
  editable,
}: {
  orderId: string;
  items: DesignerItemView[];
  editable: boolean;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const approve = useAdminAction(approveDesignerArtworkAction, {
    onSuccess: () => {
      setConfirming(false);
      router.refresh();
    },
  });
  const pending = items.filter((item) => !item.approvedAt);
  const ready =
    pending.length > 0 &&
    pending.every((item) => item.frontArtworkUrl || item.backArtworkUrl);

  return (
    <div className="flex flex-col gap-6">
      {items.map((item) => (
        <DesignerItemCard key={item.id} orderId={orderId} item={item} editable={editable} />
      ))}
      {editable && (
        <div className="flex flex-col gap-3 border border-border bg-carbon/40 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="font-body text-sm text-muted">
            {ready
              ? "Approving locks the artwork and sends the whole order to Printify."
              : "Upload artwork for every designer item before approving."}
          </p>
          <button
            type="button"
            onClick={() => setConfirming(true)}
            disabled={!ready || approve.pending}
            className={buttonClass.primary}
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden />
            Approve &amp; submit
          </button>
        </div>
      )}
      <ConfirmDialog
        open={confirming}
        title="Approve artwork"
        description="The order goes to Printify with these files. With PRINTIFY_DRY_RUN on, the payload is only logged."
        confirmLabel="Approve & submit"
        pending={approve.pending}
        onConfirm={() => approve.run({ orderId })}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}

function DesignerItemCard({
  orderId,
  item,
  editable,
}: {
  orderId: string;
  item: DesignerItemView;
  editable: boolean;
}) {
  const sides: Side[] =
    item.productType === "mug" ? ["front"] : [item.artworkSide, item.artworkSide === "front" ? "back" : "front"];

  return (
    <div className="border border-border p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="font-sub text-sm font-bold uppercase tracking-widest text-white">
          {item.title}
        </p>
        {item.approvedAt ? (
          <StatusBadge tone="success">
            Approved {formatDate(item.approvedAt)}
            {item.approvedBy ? ` · ${item.approvedBy}` : ""}
          </StatusBadge>
        ) : (
          <StatusBadge tone="attention">Needs artwork</StatusBadge>
        )}
      </div>
      <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
        {sides.map((side) => (
          <ArtworkSlot
            key={side}
            orderId={orderId}
            item={item}
            side={side}
            url={side === "front" ? item.frontArtworkUrl : item.backArtworkUrl}
            editable={editable}
          />
        ))}
      </div>
    </div>
  );
}

function ArtworkSlot({
  orderId,
  item,
  side,
  url,
  editable,
}: {
  orderId: string;
  item: DesignerItemView;
  side: Side;
  url: string | null;
  editable: boolean;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const prepare = useAdminAction(prepareDesignerUploadAction, { successMessage: "Uploading" });
  const save = useAdminAction(setDesignerArtworkAction, { onSuccess: () => router.refresh() });
  const busy = uploading || prepare.pending || save.pending;

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.type !== "image/png") {
      toast.error("Print files must be PNG.");
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error("Print files must be 50 MB or smaller.");
      return;
    }
    setUploading(true);
    try {
      const target = await prepare.run({ orderId, itemId: item.id });
      if (!target.ok || !target.data.publicUrl) return;
      const { error } = await supabase.storage
        .from(target.data.bucket)
        .uploadToSignedUrl(target.data.path, target.data.token, file, {
          contentType: "image/png",
        });
      if (error) {
        toast.error(`Upload failed: ${error.message}`);
        return;
      }
      await save.run({ orderId, itemId: item.id, side, url: target.data.publicUrl });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <p className={labelClass}>
        {side} {side === item.artworkSide ? "(artwork side)" : "(optional)"}
      </p>
      <GarmentPreview item={item} side={side} url={url} />
      {url && (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="break-all font-mono text-xs text-muted underline hover:text-white"
        >
          Open print file
        </a>
      )}
      {editable && (
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            type="file"
            accept="image/png"
            className="hidden"
            onChange={upload}
          />
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={busy}
            className={buttonClass.ghost}
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            ) : (
              <ImagePlus className="h-3.5 w-3.5" aria-hidden />
            )}
            {url ? "Replace" : "Upload PNG"}
          </button>
          {url && (
            <button
              type="button"
              onClick={() => save.run({ orderId, itemId: item.id, side, url: null })}
              disabled={busy}
              className={buttonClass.ghost}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
              Remove
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function GarmentPreview({
  item,
  side,
  url,
}: {
  item: DesignerItemView;
  side: Side;
  url: string | null;
}) {
  const base = getBlankMockupImage(
    item.productType ?? undefined,
    item.color ?? undefined,
    side,
    item.size
  );
  const zone = getMockupPrintZone(item.productType ?? undefined, side, item.size);

  if (!base) {
    return (
      <div className="flex aspect-square items-center justify-center bg-[repeating-conic-gradient(#222_0_25%,#2c2c2c_0_50%)] bg-[length:24px_24px]">
        {url ? (
          <div className="relative h-full w-full">
            <Image src={url} alt={`${side} print file`} fill unoptimized className="object-contain" />
          </div>
        ) : (
          <span className="font-body text-xs text-muted">No file</span>
        )}
      </div>
    );
  }

  return (
    <div className="relative bg-white">
      <Image src={base} alt="" width={1024} height={1024} className="block h-auto w-full" />
      <div
        className={`absolute flex items-center justify-center ${url ? "" : "border border-dashed border-ignition/70"}`}
        style={{
          left: `${zone.xPct * 100}%`,
          top: `${zone.yPct * 100}%`,
          width: `${zone.widthPct * 100}%`,
          height: `${zone.heightPct * 100}%`,
        }}
      >
        {url ? (
          <Image
            src={url}
            alt={`${side} print file on garment`}
            fill
            unoptimized
            className="object-contain"
          />
        ) : (
          <span className="font-sub text-[10px] font-bold uppercase tracking-widest text-ignition">
            Print area
          </span>
        )}
      </div>
    </div>
  );
}
