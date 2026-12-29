"use client";

import { useRouter } from "next/navigation";
import { inputClass } from "./classes";
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";

export function MobileSort({ options, current }: {
  options: { href: string; label: string }[];
  current: string;
}) {
  const router = useRouter();
  return (
    <label className="mb-3 flex items-center gap-3 text-sm text-muted md:hidden">
      Sort
      <select aria-label="Sort" className={inputClass} value={current} onChange={event => router.replace(event.target.value, { scroll: false })}>
        {!current && <option disabled value="">Choose order</option>}
        {options.map(option => <option key={option.href} value={option.href}>{option.label}</option>)}
      </select>
    </label>
  );
}

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button type="button" aria-label={`Copy ${label}`} title={`Copy ${label}`}
      className="inline-flex items-center p-2 align-middle text-muted hover:text-white"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          toast.success("Copied " + label);
          setTimeout(() => setCopied(false), 1800);
        } catch { toast.error("Clipboard unavailable. Select and copy the text manually."); }
      }}>
      {copied ? <Check size={15}/> : <Copy size={15}/>}
    </button>
  );
}
