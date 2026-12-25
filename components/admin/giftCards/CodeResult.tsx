"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { buttonClass } from "@/components/admin/ui/classes";

export function CodeResult({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const Icon = copied ? Check : Copy;

  return (
    <div className="flex flex-col gap-3">
      <p className="ph-no-capture select-all break-all border border-border bg-carbon p-4 text-center font-mono text-lg text-white">
        {code}
      </p>
      <button
        type="button"
        className={buttonClass.secondary}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(code);
            setCopied(true);
          } catch {
            toast.error("Couldn't copy. Select the code instead.");
          }
        }}
      >
        <Icon className="h-4 w-4" aria-hidden />
        {copied ? "Copied" : "Copy code"}
      </button>
    </div>
  );
}
