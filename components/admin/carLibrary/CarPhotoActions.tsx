"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Download, Loader2, Pencil, Trash2 } from "lucide-react";
import type { FormState } from "@/lib/admin/action";
import {
  CAR_PHOTO_ANGLES,
  CAR_PHOTO_PERMISSIONS,
  type CarPhoto,
  type CarPhotoAngle,
  type CarPhotoPermission,
} from "@/lib/carLibrary/options";
import {
  deleteCarPhotoAction,
  updateCarPhotoAction,
} from "@/app/(admin)/admin/car-library/actions";
import { ConfirmDialog } from "@/components/admin/ui/ConfirmDialog";
import { FormMessage, SelectField, TextareaField, TextField } from "@/components/admin/ui/Form";
import { Modal } from "@/components/admin/ui/Modal";
import { useAdminAction } from "@/components/admin/ui/useAdminAction";
import { buttonClass } from "@/components/admin/ui/classes";

function CheckboxField({
  label,
  name,
  defaultChecked,
}: {
  label: string;
  name: string;
  defaultChecked: boolean;
}) {
  return (
    <label className="flex items-center gap-3 font-body text-sm text-white">
      <input
        type="checkbox"
        name={name}
        defaultChecked={defaultChecked}
        className="h-4 w-4 accent-ignition"
      />
      {label}
    </label>
  );
}

function EditForm({
  photo,
  onClose,
  onDone,
}: {
  photo: CarPhoto;
  onClose: () => void;
  onDone: () => void;
}) {
  const [state, setState] = useState<FormState>(null);
  const update = useAdminAction(updateCarPhotoAction, { onSuccess: onDone });

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "");
    setState(
      await update.run({
        id: photo.id,
        title: text("title"),
        make: text("make"),
        model: text("model"),
        year: text("year"),
        color: text("color"),
        angle: text("angle") as CarPhotoAngle | "",
        permission: text("permission") as CarPhotoPermission,
        hasWatermark: form.has("hasWatermark"),
        hasVisiblePlate: form.has("hasVisiblePlate"),
        notes: text("notes"),
      })
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <TextField
        label="Title"
        name="title"
        state={state}
        defaultValue={photo.title}
        maxLength={120}
        required
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Make" name="make" state={state} defaultValue={photo.make ?? ""} maxLength={60} />
        <TextField label="Model" name="model" state={state} defaultValue={photo.model ?? ""} maxLength={80} />
        <TextField label="Year" name="year" state={state} defaultValue={photo.year ?? ""} maxLength={20} />
        <TextField label="Colour" name="color" state={state} defaultValue={photo.color ?? ""} maxLength={40} />
        <SelectField
          label="Angle"
          name="angle"
          state={state}
          defaultValue={photo.angle ?? ""}
          options={[{ value: "", label: "Not set" }, ...CAR_PHOTO_ANGLES]}
        />
        <SelectField
          label="Permission"
          name="permission"
          state={state}
          defaultValue={photo.permission}
          options={CAR_PHOTO_PERMISSIONS}
        />
      </div>
      <CheckboxField label="Number plate visible" name="hasVisiblePlate" defaultChecked={photo.hasVisiblePlate} />
      <CheckboxField label="Watermark or credit visible" name="hasWatermark" defaultChecked={photo.hasWatermark} />
      <TextareaField label="Notes" name="notes" state={state} defaultValue={photo.notes ?? ""} maxLength={1000} />
      <FormMessage state={state} />
      <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onClose} disabled={update.pending} className={buttonClass.secondary}>
          Cancel
        </button>
        <button type="submit" disabled={update.pending} className={buttonClass.primary}>
          {update.pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          Save
        </button>
      </div>
    </form>
  );
}

export function CarPhotoActions({ photo }: { photo: CarPhoto }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const remove = useAdminAction(deleteCarPhotoAction, {
    onSuccess: () => {
      setDeleting(false);
      router.refresh();
    },
  });

  return (
    <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
      {photo.downloadUrl && (
        <a href={photo.downloadUrl} className={buttonClass.ghost} aria-label={`Download ${photo.title}`}>
          <Download className="h-3.5 w-3.5" aria-hidden />
        </a>
      )}
      <button
        type="button"
        onClick={() => setEditing(true)}
        className={buttonClass.ghost}
        aria-label={`Edit ${photo.title}`}
      >
        <Pencil className="h-3.5 w-3.5" aria-hidden />
      </button>
      <button
        type="button"
        onClick={() => setDeleting(true)}
        className={buttonClass.ghost}
        aria-label={`Delete ${photo.title}`}
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden />
      </button>
      <Modal open={editing} onClose={() => setEditing(false)} title="Edit car photo" size="xl">
        <EditForm
          photo={photo}
          onClose={() => setEditing(false)}
          onDone={() => {
            setEditing(false);
            router.refresh();
          }}
        />
      </Modal>
      <ConfirmDialog
        open={deleting}
        title="Delete photo?"
        description={`${photo.title} is permanently removed from the car library.`}
        confirmLabel="Delete"
        tone="danger"
        pending={remove.pending}
        onCancel={() => setDeleting(false)}
        onConfirm={() => remove.run({ id: photo.id })}
      />
    </div>
  );
}
