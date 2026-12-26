"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";

export function CopyField({ label, value }: { label: string; value: string }) {
  const id = useId();
  const [status, setStatus] = useState<string | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("Copied");
    } catch {
      setStatus("Couldn't copy. Select the text and copy it instead.");
    }
  }

  return (
    <div>
      <label htmlFor={id} className="font-sub text-xs font-bold uppercase tracking-widest text-muted">
        {label}
      </label>
      <div className="mt-2 flex gap-3">
        <input
          id={id}
          readOnly
          value={value}
          onFocus={(event) => event.target.select()}
          className="w-full min-w-0 border border-border bg-carbon px-4 py-3 font-mono text-base text-white outline-none focus:border-ignition sm:text-sm"
        />
        <Button onClick={copy}>
          Copy<span className="sr-only"> {label.toLowerCase()}</span>
        </Button>
      </div>
      <p role="status" className="mt-2 min-h-5 text-sm text-white">
        {status}
      </p>
    </div>
  );
}
