"use client";

import { useRouter } from "next/navigation";
import { Loader2, RefreshCw } from "lucide-react";
import { syncProductAction } from "@/app/(admin)/admin/products/actions";
import { useAdminAction } from "@/components/admin/ui/useAdminAction";
import { buttonClass } from "@/components/admin/ui/classes";

export function ProductSyncButton({
  productId,
  syncedAt,
}: {
  productId: string;
  syncedAt: string | null;
}) {
  const router = useRouter();
  const { run, pending } = useAdminAction(syncProductAction, {
    onSuccess: () => router.refresh(),
  });

  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="font-body text-xs text-muted">
        {syncedAt ? `Last synced ${new Date(syncedAt).toLocaleString()}` : "Never synced"}
      </span>
      <button
        type="button"
        onClick={() => run({ id: productId })}
        disabled={pending}
        className={buttonClass.secondary}
      >
        {pending ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        ) : (
          <RefreshCw className="h-4 w-4" aria-hidden />
        )}
        Sync from Printify
      </button>
    </div>
  );
}
