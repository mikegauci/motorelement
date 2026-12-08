"use client";

import { useFormState } from "react-dom";
import { updateProductAction } from "@/app/(admin)/admin/products/actions";
import type { FormState } from "@/lib/admin/action";
import { PRODUCT_TYPES, PRODUCT_VISIBILITIES, type Product } from "@/types/product";
import {
  FormMessage,
  SelectField,
  SubmitButton,
  TextareaField,
  TextField,
} from "@/components/admin/ui/Form";
import { useFormResult } from "@/components/admin/ui/useFormResult";

const VISIBILITY_LABELS: Record<string, string> = {
  public: "Public — storefront",
  hidden: "Hidden — not sold",
  internal: "Internal — studio only",
};

export function ProductDetailsForm({ product }: { product: Product }) {
  const [state, formAction] = useFormState<FormState, FormData>(updateProductAction, null);
  useFormResult(state);

  return (
    <form action={formAction} className="grid gap-4 sm:grid-cols-2" noValidate>
      <input type="hidden" name="id" value={product.id} />
      <TextField label="Name" name="name" state={state} defaultValue={product.name} />
      <TextField
        label="Slug"
        name="slug"
        state={state}
        defaultValue={product.slug}
        hint="Changing it breaks existing links to the product page."
      />
      <SelectField
        label="Type"
        name="type"
        state={state}
        defaultValue={product.type}
        options={PRODUCT_TYPES.map((type) => ({ value: type, label: type }))}
      />
      <SelectField
        label="Visibility"
        name="visibility"
        state={state}
        defaultValue={product.visibility}
        options={PRODUCT_VISIBILITIES.map((value) => ({
          value,
          label: VISIBILITY_LABELS[value] ?? value,
        }))}
      />
      <TextField
        label="Sort order"
        name="sortOrder"
        type="number"
        min={0}
        max={1000}
        state={state}
        defaultValue={product.sortOrder}
        hint="Lower numbers show first in product lists."
      />
      <div className="sm:col-span-2">
        <TextareaField
          label="Description"
          name="description"
          state={state}
          defaultValue={product.description ?? ""}
          rows={4}
          hint="Internal notes for now; the product page copy is unchanged."
        />
      </div>
      <div className="flex items-center gap-4 sm:col-span-2">
        <SubmitButton>Save details</SubmitButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
