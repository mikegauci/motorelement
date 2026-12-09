"use client";

import { useState } from "react";
import { setDiscountActiveAction } from "@/app/(admin)/admin/discounts/actions";
import type { Discount } from "@/lib/stripe/discounts";
import { ConfirmDialog } from "@/components/admin/ui/ConfirmDialog";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { useAdminAction } from "@/components/admin/ui/useAdminAction";
import { buttonClass } from "@/components/admin/ui/classes";
import { discountState } from "./format";

export function DiscountActiveToggle({ discount }: { discount: Discount }) {
  const [current, setCurrent] = useState(discount);
  const [confirming, setConfirming] = useState(false);
  const { run, pending } = useAdminAction(setDiscountActiveAction, {
    onSuccess: setCurrent,
  });

  const state = discountState(current);

  return (
    <div className="flex items-center justify-between gap-3">
      <StatusBadge tone={state.tone}>{state.label}</StatusBadge>
      {current.active ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => setConfirming(true)}
          className={buttonClass.ghost}
        >
          Deactivate
        </button>
      ) : (
        <button
          type="button"
          disabled={pending}
          onClick={() => run({ id: current.id, active: true })}
          className={buttonClass.ghost}
        >
          Reactivate
        </button>
      )}
      <ConfirmDialog
        open={confirming}
        onCancel={() => setConfirming(false)}
        title={`Deactivate ${current.code}?`}
        description="Customers can no longer use this code. Orders already placed keep their discount. You can reactivate it later."
        confirmLabel="Deactivate"
        tone="danger"
        pending={pending}
        onConfirm={async () => {
          const result = await run({ id: current.id, active: false });
          if (result.ok) setConfirming(false);
        }}
      />
    </div>
  );
}
