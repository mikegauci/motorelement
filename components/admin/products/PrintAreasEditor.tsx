"use client";

import { useCallback, useState } from "react";
import { useFormState } from "react-dom";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import {
  deletePrintAreaAction,
  savePrintAreaAction,
} from "@/app/(admin)/admin/products/actions";
import type { FormState } from "@/lib/admin/action";
import type { PrintAreaPlacement } from "@/types/product";
import { FormMessage, SelectField, SubmitButton, TextField } from "@/components/admin/ui/Form";
import { ConfirmDialog } from "@/components/admin/ui/ConfirmDialog";
import { useAdminAction } from "@/components/admin/ui/useAdminAction";
import { useFormResult } from "@/components/admin/ui/useFormResult";
import { buttonClass } from "@/components/admin/ui/classes";

const POSITIONS = [
  { value: "front", label: "Front" },
  { value: "back", label: "Back" },
];

function PlacementForm({
  productId,
  placement,
  colors,
  onSaved,
  onDelete,
}: {
  productId: string;
  placement: PrintAreaPlacement | null;
  colors: string[];
  onSaved: () => void;
  onDelete?: () => void;
}) {
  const [state, formAction] = useFormState<FormState, FormData>(savePrintAreaAction, null);
  useFormResult(state, onSaved);

  return (
    <form
      action={formAction}
      className="grid grid-cols-2 gap-3 border border-border p-4 sm:grid-cols-4 lg:grid-cols-7 lg:items-start"
      noValidate
    >
      <input type="hidden" name="id" value={placement?.id ?? ""} />
      <input type="hidden" name="productId" value={productId} />
      <SelectField
        label="Side"
        name="position"
        state={state}
        defaultValue={placement?.position ?? "front"}
        options={POSITIONS}
      />
      <SelectField
        label="Color"
        name="color"
        state={state}
        defaultValue={placement?.color ?? ""}
        options={[
          { value: "", label: "Any color" },
          ...Array.from(new Set([...colors, ...(placement?.color ? [placement.color] : [])])).map(
            (color) => ({ value: color, label: color })
          ),
        ]}
      />
      <TextField label="X" name="x" type="number" step="0.01" min={0} max={1} state={state} defaultValue={placement?.x ?? 0.5} />
      <TextField label="Y" name="y" type="number" step="0.01" min={0} max={1} state={state} defaultValue={placement?.y ?? 0.5} />
      <TextField label="Scale" name="scale" type="number" step="0.01" min={0.01} max={2} state={state} defaultValue={placement?.scale ?? 1} />
      <TextField label="Angle" name="angle" type="number" step="1" min={-360} max={360} state={state} defaultValue={placement?.angle ?? 0} />
      <div className="col-span-2 flex flex-wrap items-end gap-2 sm:col-span-4 lg:col-span-1 lg:pt-6">
        <SubmitButton variant={placement ? "secondary" : "primary"}>
          {placement ? "Save" : "Add"}
        </SubmitButton>
        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            className={`${buttonClass.ghost} h-10`}
            aria-label="Remove placement"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
          </button>
        )}
      </div>
      <div className="col-span-full empty:hidden">
        <FormMessage state={state} />
      </div>
    </form>
  );
}

export function PrintAreasEditor({
  productId,
  placements,
  colors,
}: {
  productId: string;
  placements: PrintAreaPlacement[];
  colors: string[];
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<PrintAreaPlacement | null>(null);
  const refresh = useCallback(() => router.refresh(), [router]);
  const afterAdd = useCallback(() => {
    setAdding(false);
    router.refresh();
  }, [router]);
  const remove = useAdminAction(deletePrintAreaAction, {
    onSuccess: () => {
      setPendingDelete(null);
      refresh();
    },
  });

  return (
    <div className="flex flex-col gap-3">
      {placements.length === 0 && !adding && (
        <div className="border border-dashed border-border px-6 py-8 text-center font-body text-sm text-muted">
          No custom placements. Printify centres the artwork on each side.
        </div>
      )}
      {placements.map((placement) => (
        <PlacementForm
          key={`${placement.id}:${placement.x}:${placement.y}:${placement.scale}:${placement.angle}:${placement.color}:${placement.position}`}
          productId={productId}
          placement={placement}
          colors={colors}
          onSaved={refresh}
          onDelete={() => setPendingDelete(placement)}
        />
      ))}
      {adding ? (
        <PlacementForm
          productId={productId}
          placement={null}
          colors={colors}
          onSaved={afterAdd}
          onDelete={() => setAdding(false)}
        />
      ) : (
        <div>
          <button type="button" onClick={() => setAdding(true)} className={buttonClass.secondary}>
            <Plus className="h-4 w-4" aria-hidden />
            Add placement
          </button>
        </div>
      )}
      <ConfirmDialog
        open={pendingDelete !== null}
        title="Remove placement?"
        description="Orders for this side and color fall back to the any-color row, or Printify's default placement."
        confirmLabel="Remove"
        tone="danger"
        pending={remove.pending}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => pendingDelete && remove.run({ id: pendingDelete.id, productId })}
      />
    </div>
  );
}
