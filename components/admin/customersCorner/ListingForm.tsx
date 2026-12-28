"use client";

import { useActionState } from "react";
import { approveFeeAction, createListingAction, updateListingAction } from "@/app/(admin)/admin/customers-corner/listings/actions";
import { FormMessage, SelectField, SubmitButton, TextField } from "@/components/admin/ui/Form";
import { labelClass } from "@/components/admin/ui/classes";
import { useFormResult } from "@/components/admin/ui/useFormResult";
import { CORNER_BRANDS } from "@/lib/customersCorner/brands";
import { LISTING_TYPE_LABELS, LISTING_TYPES, type ListingType } from "@/lib/customersCorner/path";
import type { FormState } from "@/lib/admin/action";

interface ListingValues {
  brand: string;
  model: string;
  year: number | null;
  first_name: string;
  instagram: string | null;
  product_types: ListingType[];
}

export function ListingForm({
  values,
  target,
}: {
  values: ListingValues;
  target: { itemId: string } | { listingId: string } | { feeId: string };
}) {
  const creating = "itemId" in target;
  const reviewing = "feeId" in target;
  const [state, formAction] = useActionState<FormState, FormData>(
    creating ? createListingAction : reviewing ? approveFeeAction : updateListingAction,
    null
  );
  useFormResult(state);
  const errors = state && !state.ok ? state.fieldErrors : undefined;

  return (
    <form action={formAction} onReset={(event) => event.preventDefault()} className="flex flex-col gap-5">
      {creating ? (
        <input type="hidden" name="item_id" value={target.itemId} />
      ) : (
        <input type="hidden" name="id" value={reviewing ? target.feeId : target.listingId} />
      )}
      <div className="grid gap-5 sm:grid-cols-2">
        <SelectField
          label="Brand"
          name="brand"
          state={state}
          defaultValue={values.brand}
          options={[{ value: "", label: "Choose a brand" }, ...CORNER_BRANDS]}
        />
        <TextField
          label="Model"
          name="model"
          state={state}
          defaultValue={values.model}
          maxLength={60}
          hint="Without the brand, such as Supra MK4. For other makes, write the full name."
        />
        <TextField label="Year" name="year" state={state} defaultValue={values.year ?? ""} inputMode="numeric" maxLength={4} hint="Optional" />
        <TextField label="Owner's first name" name="first_name" state={state} defaultValue={values.first_name} maxLength={80} />
        <TextField
          label="Instagram handle"
          name="instagram"
          state={state}
          defaultValue={values.instagram ?? ""}
          placeholder="@handle"
          maxLength={100}
          hint="Optional. Shown on the page."
        />
      </div>
      <fieldset disabled={reviewing}>
        <legend className={labelClass}>Sold as</legend>
        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
          {LISTING_TYPES.map((type) => (
            <label key={type} className="flex min-h-10 items-center gap-2 font-body text-sm text-white">
              <input
                type="checkbox"
                name="product_types"
                value={type}
                defaultChecked={values.product_types.includes(type)}
                className="h-4 w-4 accent-ignition"
              />
              {LISTING_TYPE_LABELS[type]}
            </label>
          ))}
        </div>
        {errors?.product_types && <p className="font-body text-xs text-redline">{errors.product_types[0]}</p>}
      </fieldset>
      {creating && (
        <div>
          <label className="flex items-start gap-2 font-body text-sm text-white">
            <input type="checkbox" name="owner_agreed" className="mt-0.5 h-4 w-4 accent-ignition" />
            The owner confirmed that the photo is theirs and that we can sell this design.
          </label>
          {errors?.owner_agreed && <p className="mt-1 font-body text-xs text-redline">{errors.owner_agreed[0]}</p>}
        </div>
      )}
      <FormMessage state={state} />
      <div>
        <SubmitButton>{creating || reviewing ? "List design" : "Save"}</SubmitButton>
      </div>
    </form>
  );
}
