export function GiftCardVisual({
  value,
  recipientName,
  senderName,
  code,
}: {
  value: string;
  recipientName: string;
  senderName: string;
  code: string;
}) {
  const label = "font-sub text-label font-bold uppercase text-white/60";

  return (
    <div className="ph-no-capture w-full overflow-hidden rounded-xl border border-border bg-void text-white [print-color-adjust:exact]">
      <div className="flex items-center justify-between gap-4 px-5 py-4 sm:px-7">
        <span className="font-heading text-xl tracking-wide">Motor Element</span>
        <span className={label}>Gift card</span>
      </div>
      <div className="h-1.5 bg-ignition" />
      <div className="px-5 pb-5 pt-7 sm:px-7 sm:pb-6">
        <p className="font-heading text-6xl leading-none sm:text-7xl">{value}</p>
        <div className="mt-7 grid grid-cols-2 gap-4">
          <div className="min-w-0">
            <p className={label}>To</p>
            <p className="mt-1.5 break-words font-body text-base font-semibold">{recipientName}</p>
          </div>
          <div className="min-w-0">
            <p className={label}>From</p>
            <p className="mt-1.5 break-words font-body text-base font-semibold">{senderName}</p>
          </div>
        </div>
      </div>
      <div className="border-t border-border px-5 py-4 sm:px-7">
        <p className={label}>Code</p>
        <p className="mt-1.5 whitespace-nowrap font-mono text-[15px] font-bold sm:text-lg">{code}</p>
      </div>
    </div>
  );
}
