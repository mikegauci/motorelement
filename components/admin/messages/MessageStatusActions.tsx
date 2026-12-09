"use client";

import { useRouter } from "next/navigation";
import { Archive, CheckCheck, MailOpen, Undo2 } from "lucide-react";
import { setContactMessageStatusAction } from "@/app/(admin)/admin/messages/actions";
import type { ContactMessageStatus } from "@/types/customer";
import { useAdminAction } from "@/components/admin/ui/useAdminAction";
import { buttonClass } from "@/components/admin/ui/classes";

const ACTIONS: {
  status: ContactMessageStatus;
  label: string;
  icon: typeof Archive;
  showWhen: ContactMessageStatus[];
}[] = [
  { status: "replied", label: "Mark replied", icon: CheckCheck, showWhen: ["new", "read"] },
  { status: "new", label: "Mark unread", icon: MailOpen, showWhen: ["read"] },
  { status: "archived", label: "Archive", icon: Archive, showWhen: ["new", "read", "replied"] },
  { status: "read", label: "Reopen", icon: Undo2, showWhen: ["replied", "archived"] },
];

export function MessageStatusActions({
  id,
  status,
}: {
  id: string;
  status: ContactMessageStatus;
}) {
  const router = useRouter();
  const update = useAdminAction(setContactMessageStatusAction, {
    onSuccess: (next) => {
      if (next === "new") router.push("/admin/messages");
      else router.refresh();
    },
  });

  return (
    <>
      {ACTIONS.filter((action) => action.showWhen.includes(status)).map((action) => {
        const Icon = action.icon;
        return (
          <button
            key={action.status}
            type="button"
            disabled={update.pending}
            onClick={() => update.run({ id, status: action.status })}
            className={buttonClass.secondary}
          >
            <Icon className="h-4 w-4" aria-hidden />
            {action.label}
          </button>
        );
      })}
    </>
  );
}
