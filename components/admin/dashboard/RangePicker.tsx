"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { buttonClass, inputClass, labelClass } from "@/components/admin/ui/classes";

const PRESETS = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
  { value: "all", label: "All time" },
] as const;

export function RangePicker({
  active,
  from,
  to,
}: {
  active: string;
  from: string | null;
  to: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [customFrom, setCustomFrom] = useState(from?.slice(0, 10) ?? "");
  const [customTo, setCustomTo] = useState(to?.slice(0, 10) ?? "");

  const applyCustom = () => {
    const params = new URLSearchParams();
    if (customFrom) params.set("from", customFrom);
    if (customTo) params.set("to", customTo);
    const query = params.toString();
    startTransition(() => {
      router.push(query ? `/admin/dashboard?${query}` : "/admin/dashboard");
    });
  };

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
      <nav aria-label="Date range" className="flex flex-wrap gap-2">
        {PRESETS.map((preset) => {
          const current = active === preset.value;
          return (
            <Link
              key={preset.value}
              href={`/admin/dashboard?range=${preset.value}`}
              aria-current={current ? "page" : undefined}
              className={`${buttonClass.ghost} ${
                current ? "border-ignition text-white" : ""
              }`}
            >
              {preset.label}
            </Link>
          );
        })}
      </nav>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          applyCustom();
        }}
      >
        <label className="flex flex-col gap-1">
          <span className={labelClass}>From</span>
          <input
            type="date"
            value={customFrom}
            max={customTo || undefined}
            onChange={(event) => setCustomFrom(event.target.value)}
            className={`${inputClass} h-8 w-40`}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className={labelClass}>To</span>
          <input
            type="date"
            value={customTo}
            min={customFrom || undefined}
            onChange={(event) => setCustomTo(event.target.value)}
            className={`${inputClass} h-8 w-40`}
          />
        </label>
        <button
          type="submit"
          disabled={pending || (!customFrom && !customTo)}
          className={`${buttonClass.ghost} ${active === "custom" ? "border-ignition text-white" : ""}`}
        >
          {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
          Apply
        </button>
      </form>
    </div>
  );
}
