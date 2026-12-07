"use client";

import { useState } from "react";
import { setProductActiveAction } from "@/app/(admin)/admin/products/actions";
import type { Product } from "@/types/product";
import { ConfirmDialog } from "@/components/admin/ui/ConfirmDialog";
import { useAdminAction } from "@/components/admin/ui/useAdminAction";
import { buttonClass } from "@/components/admin/ui/classes";

export function ProductActiveToggle({ product }: { product: Product }) {
  const [open, setOpen] = useState(false);
  const { run, pending } = useAdminAction(setProductActiveAction, {
    onSuccess: () => setOpen(false),
  });
  const nextActive = !product.active;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={buttonClass.ghost}
      >
        {product.active ? "Deactivate" : "Activate"}
      </button>
      <ConfirmDialog
        open={open}
        title={nextActive ? "Activate product?" : "Deactivate product?"}
        description={
          nextActive
            ? `${product.name} will be available again${product.visibility === "public" ? " on the storefront" : ""}.`
            : product.visibility === "public"
              ? `${product.name} will be hidden from the storefront and can no longer be ordered.`
              : `${product.name} will no longer be offered in the studio.`
        }
        confirmLabel={nextActive ? "Activate" : "Deactivate"}
        tone={nextActive ? "primary" : "danger"}
        pending={pending}
        onCancel={() => setOpen(false)}
        onConfirm={() => run({ id: product.id, active: nextActive })}
      />
    </>
  );
}
