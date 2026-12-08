"use client";

import { useRouter } from "next/navigation";
import { Loader2, Send } from "lucide-react";
import { resendOrderEmailAction } from "@/app/(admin)/admin/orders/actions";
import type { OrderEmailType } from "@/lib/email/templates/orderEmails";
import { useAdminAction } from "@/components/admin/ui/useAdminAction";
import { buttonClass } from "@/components/admin/ui/classes";

export function ResendEmailButton({
  orderId,
  type,
}: {
  orderId: string;
  type: OrderEmailType;
}) {
  const router = useRouter();
  const { run, pending } = useAdminAction(resendOrderEmailAction, {
    onSuccess: () => router.refresh(),
  });

  return (
    <button
      type="button"
      onClick={() => run({ orderId, type })}
      disabled={pending}
      className={buttonClass.ghost}
    >
      {pending ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
      ) : (
        <Send className="h-3.5 w-3.5" aria-hidden />
      )}
      Resend
    </button>
  );
}
