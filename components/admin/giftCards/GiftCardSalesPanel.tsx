"use client";

import { useActionState, useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { setGiftCardSalesAction } from "@/app/(admin)/admin/gift-cards/actions";
import { FormMessage, SubmitButton } from "@/components/admin/ui/Form";
import { Modal } from "@/components/admin/ui/Modal";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { buttonClass } from "@/components/admin/ui/classes";
import { useFormResult } from "@/components/admin/ui/useFormResult";
import { formatDateTime } from "@/components/admin/orders/format";
import type { FormState } from "@/lib/admin/action";
import { GIFT_CARDS_PATH } from "@/lib/giftCards/options";
import type { GiftCardSalesSetting } from "@/lib/giftCards/sales";

function SwitchForm({ enabled, onDone }: { enabled: boolean; onDone: () => void }) {
  const [state, formAction] = useActionState<FormState, FormData>(setGiftCardSalesAction, null);
  useFormResult(state, onDone);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="enabled" value={String(!enabled)} />
      <FormMessage state={state} />
      <div className="flex justify-end">
        <SubmitButton variant={enabled ? "danger" : "primary"}>{enabled ? "Turn off" : "Turn on"}</SubmitButton>
      </div>
    </form>
  );
}

export function GiftCardSalesPanel({ sales }: { sales: GiftCardSalesSetting }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const done = useCallback(() => {
    setOpen(false);
    router.refresh();
  }, [router]);

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border border-border bg-obsidian p-4">
      <div className="min-w-0 font-body text-sm text-muted">
        <p className="flex flex-wrap items-center gap-2 text-white">
          Gift card sales
          <StatusBadge tone={sales.enabled ? "success" : "neutral"}>{sales.enabled ? "On" : "Off"}</StatusBadge>
        </p>
        <p className="mt-1">
          {sales.enabled
            ? "Customers can buy gift cards."
            : "Only signed-in staff can see the page. A purchase there takes a real payment on the live site."}
          {sales.updatedBy && ` Changed by ${sales.updatedBy}, ${formatDateTime(sales.updatedAt)}.`}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href={GIFT_CARDS_PATH} target="_blank" className={buttonClass.secondary}>
          View page
        </Link>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={sales.enabled ? buttonClass.danger : buttonClass.primary}
        >
          {sales.enabled ? "Turn off" : "Turn on"}
        </button>
      </div>
      <Modal
        open={open}
        onClose={close}
        title={sales.enabled ? "Turn off sales" : "Turn on sales"}
        description={
          sales.enabled
            ? "The page and its links disappear for customers. A checkout already open can still be paid, and scheduled cards still go out."
            : "Customers will be able to buy gift cards straight away. They can't spend them at checkout yet, so wait until that is live."
        }
      >
        <SwitchForm enabled={sales.enabled} onDone={done} />
      </Modal>
    </div>
  );
}
