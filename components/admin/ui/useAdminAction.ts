"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/admin/action";

export function useAdminAction<I, T>(
  action: (input: I) => Promise<ActionResult<T>>,
  options: { successMessage?: string; onSuccess?: (data: T) => void } = {}
) {
  const [pending, startTransition] = useTransition();

  const run = (input: I) =>
    new Promise<ActionResult<T>>((resolve) => {
      startTransition(async () => {
        let result: ActionResult<T>;
        try {
          result = await action(input);
        } catch {
          result = { ok: false, error: "Network error. Try again." };
        }
        if (result.ok) {
          toast.success(result.message ?? options.successMessage ?? "Saved");
          options.onSuccess?.(result.data);
        } else {
          toast.error(result.error);
        }
        resolve(result);
      });
    });

  return { run, pending };
}
