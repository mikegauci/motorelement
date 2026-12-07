const TONES = {
  neutral: "bg-carbon text-muted",
  info: "bg-blue-900/30 text-blue-400",
  success: "bg-green-900/30 text-green-400",
  warning: "bg-yellow-900/30 text-yellow-400",
  attention: "bg-orange-900/30 text-orange-400",
  progress: "bg-purple-900/30 text-purple-400",
  danger: "bg-red-900/40 text-red-300",
} as const;

export type BadgeTone = keyof typeof TONES;

export function StatusBadge({
  tone = "neutral",
  children,
}: {
  tone?: BadgeTone;
  children: React.ReactNode;
}) {
  return (
    <span
      className={`inline-block whitespace-nowrap px-2 py-1 font-sub text-xs font-bold uppercase tracking-widest ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}
