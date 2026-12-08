"use client";

import { useCallback, useState } from "react";
import { useFormState } from "react-dom";
import { useRouter } from "next/navigation";
import { createProductAction } from "@/app/(admin)/admin/products/actions";
import type { FormState } from "@/lib/admin/action";
import { PRODUCT_TYPES } from "@/types/product";
import {
  FormMessage,
  SelectField,
  SubmitButton,
  TextField,
} from "@/components/admin/ui/Form";
import { useFormResult } from "@/components/admin/ui/useFormResult";

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function ProductCreateForm() {
  const router = useRouter();
  const [state, formAction] = useFormState<FormState, FormData>(createProductAction, null);
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);

  const onCreated = useCallback(
    (data: unknown) => {
      const id = (data as { id?: string } | undefined)?.id;
      if (id) router.push(`/admin/products/${id}`);
    },
    [router]
  );
  useFormResult(state, onCreated);

  return (
    <form action={formAction} className="flex max-w-xl flex-col gap-4" noValidate>
      <TextField
        label="Name"
        name="name"
        state={state}
        autoComplete="off"
        autoFocus
        onChange={(event) => {
          if (!slugTouched) setSlug(slugify(event.target.value));
        }}
      />
      <TextField
        label="Slug"
        name="slug"
        state={state}
        value={slug}
        onChange={(event) => {
          setSlugTouched(true);
          setSlug(event.target.value);
        }}
        hint="Used in the URL: /product/your-slug"
        autoComplete="off"
      />
      <SelectField
        label="Type"
        name="type"
        state={state}
        options={PRODUCT_TYPES.map((type) => ({ value: type, label: type }))}
      />
      <TextField
        label="Printify product ID"
        name="printifyProductId"
        state={state}
        hint="From the Printify product URL, e.g. 6a4d1b5c6c67e7b25505eece"
        autoComplete="off"
        spellCheck={false}
      />
      <FormMessage state={state} />
      <div>
        <SubmitButton>Create and sync</SubmitButton>
      </div>
    </form>
  );
}
