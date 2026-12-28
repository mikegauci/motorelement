"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  rejectFeeAction,
  restoreListingAction,
  setGoogleShoppingAction,
  takeDownListingAction,
} from "@/app/(admin)/admin/customers-corner/listings/actions";
import { ConfirmDialog } from "@/components/admin/ui/ConfirmDialog";
import { buttonClass } from "@/components/admin/ui/classes";
import { useAdminAction } from "@/components/admin/ui/useAdminAction";
import { CORNER_ADMIN_PATH } from "@/lib/customersCorner/path";

export function GoogleShoppingTick({ id, name, enabled }: { id: string; name: string; enabled: boolean }) {
  const router = useRouter();
  const { run, pending } = useAdminAction(setGoogleShoppingAction, { onSuccess: () => router.refresh() });
  return (
    <input
      type="checkbox"
      aria-label={`Send ${name} to Google Shopping`}
      checked={enabled}
      disabled={pending}
      onChange={(event) => run({ id, enabled: event.target.checked })}
      className="h-5 w-5 accent-ignition disabled:opacity-50"
    />
  );
}

export function ListingStatusButton({ id, live }: { id: string; live: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { run, pending } = useAdminAction(live ? takeDownListingAction : restoreListingAction, {
    onSuccess: () => {
      setOpen(false);
      router.refresh();
    },
  });
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={live ? buttonClass.danger : buttonClass.secondary}>
        {live ? "Take down" : "Restore"}
      </button>
      <ConfirmDialog
        open={open}
        title={live ? "Take this design down" : "Restore this design"}
        description={
          live
            ? "Its page stops working and its preview pictures are deleted. You can restore it later."
            : "New preview pictures are made from the print file, and the page works again at the same address."
        }
        confirmLabel={live ? "Take down" : "Restore"}
        tone={live ? "danger" : "primary"}
        pending={pending}
        onConfirm={() => run({ id })}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}

export function RejectFeeButton({ id }: { id: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { run, pending } = useAdminAction(rejectFeeAction, {
    onSuccess: () => {
      setOpen(false);
      router.push(CORNER_ADMIN_PATH);
    },
  });
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={buttonClass.danger}>
        Turn down
      </button>
      <ConfirmDialog
        open={open}
        title="Turn this design down"
        description="It won't be listed. You'll get an email with the fee to refund. The customer isn't told, so write to them yourself."
        confirmLabel="Turn down"
        tone="danger"
        pending={pending}
        onConfirm={() => run({ id })}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}
