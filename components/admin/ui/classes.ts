export const labelClass =
  "font-sub text-xs font-bold uppercase tracking-widest text-muted";

export const inputClass =
  "h-10 w-full border border-border bg-carbon px-3 font-body text-sm text-white placeholder:text-muted/70 outline-none transition-colors focus:border-ignition disabled:opacity-50 aria-[invalid=true]:border-redline";

export const buttonClass = {
  primary:
    "inline-flex h-10 items-center justify-center gap-2 bg-ignition px-5 font-sub text-xs font-bold uppercase tracking-widest text-white transition-colors hover:bg-ignition/90 disabled:cursor-not-allowed disabled:opacity-50",
  secondary:
    "inline-flex h-10 items-center justify-center gap-2 border border-border bg-carbon px-5 font-sub text-xs font-bold uppercase tracking-widest text-white transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50",
  danger:
    "inline-flex h-10 items-center justify-center gap-2 bg-redline px-5 font-sub text-xs font-bold uppercase tracking-widest text-white transition-colors hover:bg-redline/90 disabled:cursor-not-allowed disabled:opacity-50",
  ghost:
    "inline-flex h-8 items-center justify-center gap-1.5 border border-border px-3 font-sub text-xs font-bold uppercase tracking-widest text-muted transition-colors hover:border-white/30 hover:text-white disabled:cursor-not-allowed disabled:opacity-50",
} as const;

export type ButtonVariant = keyof typeof buttonClass;
