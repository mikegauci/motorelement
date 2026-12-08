"use client";

import { useEffect, useRef } from "react";
import { toast } from "sonner";
import type { FormState } from "@/lib/admin/action";

export function useFormResult(
  state: FormState,
  onSuccess?: (data: unknown) => void
) {
  const handled = useRef<FormState>(null);

  useEffect(() => {
    if (!state?.ok || handled.current === state) return;
    handled.current = state;
    toast.success(state.message ?? "Saved");
    onSuccess?.(state.data);
  }, [state, onSuccess]);
}
