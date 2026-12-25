import Image from "next/image";
import logo from "@/public/motor-element.png";

export function GiftCardFace({ value, className = "" }: { value?: string; className?: string }) {
  return (
    <div
      className={`relative aspect-[8/5] w-full overflow-hidden rounded-[4%/6.4%] bg-gradient-to-br from-[#262626] to-void text-white shadow-2xl print:shadow-none ring-1 ring-inset ring-white/15 [container-type:inline-size] [print-color-adjust:exact] ${className}`.trim()}
    >
      <svg viewBox="0 0 480 300" aria-hidden className="absolute inset-0 h-full w-full">
        <defs>
          <linearGradient id="gift-ribbon-down" x1="0" x2="1">
            <stop offset="0" stopColor="#991B1B" />
            <stop offset="0.5" stopColor="#E02B2B" />
            <stop offset="1" stopColor="#991B1B" />
          </linearGradient>
          <linearGradient id="gift-ribbon-across" x2="0" y2="1">
            <stop offset="0" stopColor="#E63333" />
            <stop offset="1" stopColor="#A31818" />
          </linearGradient>
          <linearGradient id="gift-bow" x2="0" y2="1">
            <stop offset="0" stopColor="#FF5A5A" />
            <stop offset="0.55" stopColor="#DC2626" />
            <stop offset="1" stopColor="#9F1515" />
          </linearGradient>
          <linearGradient id="gift-tail" x2="0" y2="1">
            <stop offset="0" stopColor="#8F1313" />
            <stop offset="1" stopColor="#E02B2B" />
          </linearGradient>
          <radialGradient id="gift-shadow">
            <stop offset="0" stopColor="#000" stopOpacity="0.6" />
            <stop offset="1" stopColor="#000" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect x="350" width="34" height="300" fill="url(#gift-ribbon-down)" />
        <rect y="118" width="480" height="34" fill="url(#gift-ribbon-across)" />
        <ellipse cx="367" cy="152" rx="112" ry="52" fill="url(#gift-shadow)" />
        <path d="M360 138C350 172 336 196 314 220L336 217L346 237C362 208 370 172 373 142Z" fill="url(#gift-tail)" />
        <path d="M374 138C384 172 398 196 420 220L398 217L388 237C372 208 364 172 361 142Z" fill="url(#gift-tail)" />
        <path d="M366 134C338 82 272 72 268 114C264 160 330 164 366 138Z" fill="url(#gift-bow)" />
        <path d="M368 134C396 82 462 72 466 114C470 160 404 164 368 138Z" fill="url(#gift-bow)" />
        <path d="M356 133C334 106 294 98 291 116C289 136 328 142 356 136Z" fill="#6F0C0C" />
        <path d="M378 133C400 106 440 98 443 116C445 136 406 142 378 136Z" fill="#6F0C0C" />
        <rect x="351" y="116" width="32" height="38" rx="10" fill="url(#gift-bow)" />
        <path d="M360 121C358 130 358 140 360 149M374 121C376 130 376 140 374 149" fill="none" stroke="#7F1010" strokeOpacity="0.6" strokeWidth="1.5" />
      </svg>
      <Image
        src={logo}
        alt="Motor Element"
        sizes="260px"
        loading="eager"
        className="absolute left-[6%] top-[10%] h-auto w-[46%]"
      />
      <div className="absolute bottom-[9%] left-[6%]">
        {value && <p className="font-heading text-[17cqw] font-black leading-none">{value}</p>}
        <p className={`font-sub font-bold uppercase leading-none ${value ? "mt-[2cqw] text-[3.6cqw] tracking-[0.18em] text-white/75" : "text-[9cqw] tracking-wide"}`}>
          Gift card
        </p>
      </div>
    </div>
  );
}
