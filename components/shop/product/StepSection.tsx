import { Check, ChevronDown } from "lucide-react";

export type StepState = "done" | "current" | "upcoming";

export default function StepSection({
  id,
  number,
  title,
  state,
  summary,
  collapsed = false,
  onToggle,
  action,
  children,
}: {
  id: string;
  number: number;
  title: string;
  state: StepState;
  summary?: React.ReactNode;
  collapsed?: boolean;
  onToggle?: () => void;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  const badge =
    state === "done"
      ? "border-ignition bg-ignition text-white"
      : state === "current"
        ? "border-ignition text-white"
        : "border-border text-muted";

  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="scroll-mt-24 border-t border-border py-6 transition-shadow"
    >
      <div className="flex items-center gap-3">
        <span
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-sub text-xs font-bold ${badge}`}
          aria-hidden
        >
          {state === "done" ? <Check size={14} strokeWidth={3} /> : number}
        </span>
        <div className="min-w-0 flex-1">
          <h2
            id={`${id}-title`}
            className="font-sub text-sm font-bold uppercase tracking-widest text-white"
          >
            <span className="sr-only">Step {number}: </span>
            {title}
          </h2>
          {collapsed && summary && (
            <p className="mt-0.5 truncate font-body text-xs text-muted">{summary}</p>
          )}
        </div>
        {action}
        {onToggle && (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={!collapsed}
            aria-controls={`${id}-body`}
            className="flex items-center gap-1 font-sub text-[11px] font-bold uppercase tracking-widest text-muted transition hover:text-white"
          >
            {collapsed ? "Edit" : "Hide"}
            <ChevronDown
              size={14}
              className={`transition-transform ${collapsed ? "" : "rotate-180"}`}
            />
          </button>
        )}
      </div>
      <div id={`${id}-body`} hidden={collapsed} className="mt-5">
        {children}
      </div>
    </section>
  );
}
