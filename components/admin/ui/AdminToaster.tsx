"use client";

import { Toaster } from "sonner";

export function AdminToaster() {
  return (
    <Toaster
      theme="dark"
      position="bottom-right"
      toastOptions={{
        classNames: {
          toast:
            "!rounded-none !border !border-border !bg-obsidian !font-body !text-white",
          description: "!text-muted",
          success: "[&_[data-icon]]:!text-green-400",
          error: "[&_[data-icon]]:!text-redline",
        },
      }}
    />
  );
}
