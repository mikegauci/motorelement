"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase/client";
import type { FormState } from "@/lib/admin/action";
import {
  approveCornerBuildAction,
  createCornerUploadAction,
  rejectCornerBuildAction,
  setCornerFeaturedAction,
} from "@/app/(admin)/admin/customers-corner/actions";
import { Modal } from "@/components/admin/ui/Modal";
import { ConfirmDialog } from "@/components/admin/ui/ConfirmDialog";
import { FormMessage, TextField } from "@/components/admin/ui/Form";
import { useAdminAction } from "@/components/admin/ui/useAdminAction";
import { buttonClass, inputClass, labelClass } from "@/components/admin/ui/classes";

const EXTENSIONS: Record<string, "jpg" | "png" | "webp"> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

interface CornerActionItem {
  itemId: string;
  defaultFirstName: string;
  carLabel: string;
  status: "pending" | "approved" | "rejected";
  featured: boolean;
  hasPhoto: boolean;
  hasMockup: boolean;
}

async function uploadOverride(file: File): Promise<string> {
  const extension = EXTENSIONS[file.type];
  if (!extension) throw new Error("Use a JPG, PNG or WebP image.");
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("Images must be 10 MB or smaller.");
  const target = await createCornerUploadAction({ extension });
  if (!target.ok) throw new Error(target.error);
  const { error } = await supabase.storage
    .from(target.data.bucket)
    .uploadToSignedUrl(target.data.path, target.data.token, file, { contentType: file.type });
  if (error) throw new Error(`Upload failed: ${error.message}`);
  return target.data.path;
}

function FileField({
  label,
  hint,
  onChange,
}: {
  label: string;
  hint: string;
  onChange: (file: File | null) => void;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className={labelClass}>{label}</span>
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={(event) => onChange(event.target.files?.[0] ?? null)}
        className={`${inputClass} h-auto py-2 file:mr-3 file:border-0 file:bg-white/10 file:px-3 file:py-1 file:font-sub file:text-xs file:uppercase file:text-white`}
      />
      <span className="font-body text-xs text-muted">{hint}</span>
    </label>
  );
}

function ApproveDialog({
  item,
  open,
  onClose,
  onDone,
}: {
  item: CornerActionItem;
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const [photo, setPhoto] = useState<File | null>(null);
  const [mockup, setMockup] = useState<File | null>(null);
  const [featured, setFeatured] = useState(item.featured);
  const [uploading, setUploading] = useState(false);
  const [state, setState] = useState<FormState>(null);
  const approve = useAdminAction(approveCornerBuildAction, { onSuccess: onDone });
  const busy = uploading || approve.pending;
  const isApproved = item.status === "approved";

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    let photoUpload: string | undefined;
    let mockupUpload: string | undefined;
    setUploading(true);
    try {
      [photoUpload, mockupUpload] = await Promise.all([
        photo ? uploadOverride(photo) : undefined,
        mockup ? uploadOverride(mockup) : undefined,
      ]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Upload failed";
      toast.error(message);
      setState({ ok: false, error: message });
      return;
    } finally {
      setUploading(false);
    }
    const result = await approve.run({
      itemId: item.itemId,
      firstName: String(form.get("firstName") ?? ""),
      carLabel: String(form.get("carLabel") ?? ""),
      featured,
      photoUpload,
      mockupUpload,
    });
    setState(result);
  };

  return (
    <Modal
      open={open}
      onClose={busy ? () => undefined : onClose}
      title={isApproved ? "Edit build" : "Approve build"}
      description="Shown on /customers-corner with the first name only. Featured builds also lead the homepage gallery."
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <TextField
          label="First name"
          name="firstName"
          state={state}
          defaultValue={item.defaultFirstName}
          maxLength={40}
          required
        />
        <TextField
          label="Car"
          name="carLabel"
          state={state}
          defaultValue={item.carLabel}
          placeholder="e.g. SUPRA MK4"
          maxLength={40}
          required
        />
        <FileField
          label="Car photo"
          hint={
            item.hasPhoto
              ? "Optional. Replaces the customer's photo."
              : "Required. This order has no saved car photo."
          }
          onChange={setPhoto}
        />
        <FileField
          label="Mockup"
          hint={
            item.hasMockup
              ? "Optional. Replaces the saved mockup."
              : "Required. This order has no saved mockup."
          }
          onChange={setMockup}
        />
        <label className="flex items-center gap-3 font-body text-sm text-white">
          <input
            type="checkbox"
            checked={featured}
            onChange={(event) => setFeatured(event.target.checked)}
            className="h-4 w-4 accent-ignition"
          />
          Feature on the homepage gallery
        </label>
        <FormMessage state={state} />
        <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} disabled={busy} className={buttonClass.secondary}>
            Cancel
          </button>
          <button type="submit" disabled={busy} className={buttonClass.primary}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {isApproved ? "Save" : "Approve"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function CornerBuildActions({ item }: { item: CornerActionItem }) {
  const router = useRouter();
  const [approveOpen, setApproveOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const refresh = () => router.refresh();
  const reject = useAdminAction(rejectCornerBuildAction, {
    onSuccess: () => {
      setRejectOpen(false);
      refresh();
    },
  });
  const feature = useAdminAction(setCornerFeaturedAction, { onSuccess: refresh });
  const isApproved = item.status === "approved";

  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => setApproveOpen(true)} className={buttonClass.ghost}>
        {isApproved ? "Edit" : "Approve"}
      </button>
      {isApproved && (
        <button
          type="button"
          disabled={feature.pending}
          onClick={() => feature.run({ itemId: item.itemId, featured: !item.featured })}
          className={buttonClass.ghost}
        >
          {item.featured ? "Unfeature" : "Feature"}
        </button>
      )}
      {item.status !== "rejected" && (
        <button type="button" onClick={() => setRejectOpen(true)} className={buttonClass.ghost}>
          {isApproved ? "Unpublish" : "Reject"}
        </button>
      )}
      <ApproveDialog
        key={approveOpen ? "open" : "closed"}
        item={item}
        open={approveOpen}
        onClose={() => setApproveOpen(false)}
        onDone={() => {
          setApproveOpen(false);
          refresh();
        }}
      />
      <ConfirmDialog
        open={rejectOpen}
        title={isApproved ? "Unpublish build?" : "Reject build?"}
        description={
          isApproved
            ? "It disappears from /customers-corner and the homepage, and its public images are deleted. You can approve it again later."
            : "It moves to Rejected. You can still approve it later."
        }
        confirmLabel={isApproved ? "Unpublish" : "Reject"}
        tone="danger"
        pending={reject.pending}
        onCancel={() => setRejectOpen(false)}
        onConfirm={() => reject.run({ itemId: item.itemId })}
      />
    </div>
  );
}
