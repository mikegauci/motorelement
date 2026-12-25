import { GiftCardFace } from "./GiftCardFace";

export function GiftCardVisual({
  value,
  recipientName,
  senderName,
  message,
  code,
}: {
  value: string;
  recipientName: string;
  senderName: string;
  message?: string | null;
  code: string;
}) {
  const label = "font-sub text-label font-bold uppercase text-white/60 print:text-black/60";

  return (
    <div className="ph-no-capture w-full">
      <GiftCardFace value={value} />
      <div className="mt-4 rounded-xl border border-border bg-obsidian p-5 print:border-black/20 print:bg-white print:text-black sm:p-6">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-5">
          <div className="min-w-0">
            <dt className={label}>To</dt>
            <dd className="mt-1.5 break-words font-semibold">{recipientName}</dd>
          </div>
          <div className="min-w-0">
            <dt className={label}>From</dt>
            <dd className="mt-1.5 break-words font-semibold">{senderName}</dd>
          </div>
          {message && (
            <div className="col-span-2 min-w-0">
              <dt className={label}>Message</dt>
              <dd className="mt-1.5 whitespace-pre-line break-words text-white/80 print:text-black">{message}</dd>
            </div>
          )}
          <div className="col-span-2 border-t border-border pt-5 print:border-black/20">
            <dt className={label}>Code</dt>
            <dd className="mt-1.5 whitespace-nowrap font-mono text-[15px] font-bold sm:text-lg">{code}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
