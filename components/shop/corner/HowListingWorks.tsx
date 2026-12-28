"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Check, X } from "lucide-react";
import { LISTING_FEES, MAX_LISTING_FEE, OWNER_SHARE_PERCENT } from "@/lib/customersCorner/fees";
import { OWNER_LINK_PERCENT, OWNER_MINIMUM_PAYOUT, OWNER_PAYABLE_DAYS } from "@/lib/customersCorner/terms";
import { formatCents } from "@/lib/shop/upsells";

const BUILDS = "/images/gallery/builds";
const COMMUNITY = ["supra-after", "landcruiser-after", "sw20-after-2", "mustang-after-1"];
const MAX_BUYERS = 100;
const DEFAULT_BUYERS = 10;

const PRICES = [
  { label: "T-shirt and hoodie", cents: LISTING_FEES.apparel },
  { label: "Poster", cents: LISTING_FEES.poster },
  { label: "Canvas", cents: LISTING_FEES.canvas },
  { label: "All three", cents: MAX_LISTING_FEE },
];

function Picture({ src, className = "" }: { src: string; className?: string }) {
  return (
    <span className={`relative block overflow-hidden ${className}`}>
      <Image src={src} alt="" fill sizes="(max-width: 640px) 50vw, 190px" className="object-cover" />
    </span>
  );
}

function Step({ number, title, text, children }: { number: number; title: string; text: string; children: React.ReactNode }) {
  return (
    <li>
      <div className="relative aspect-square overflow-hidden border border-border bg-carbon">
        {children}
        <span
          aria-hidden
          className="absolute left-0 top-0 flex h-8 w-8 items-center justify-center bg-ignition font-heading text-xl text-white"
        >
          {number}
        </span>
      </div>
      <h3 className="mt-3 font-heading text-2xl uppercase leading-none text-white">{title}</h3>
      <p className="mt-1.5 text-sm leading-snug text-neutral-300">{text}</p>
    </li>
  );
}

function Calculator({ teePrice }: { teePrice: number }) {
  const [buyers, setBuyers] = useState(DEFAULT_BUYERS);
  const share = Math.floor((teePrice * OWNER_SHARE_PERCENT) / 100);
  return (
    <div className="mt-8 border border-ignition bg-ignition/10 p-5">
      <label htmlFor="corner-buyers" className="block text-base text-white">
        If{" "}
        <strong>
          {buyers} {buyers === 1 ? "person buys" : "people buy"}
        </strong>{" "}
        your tee, you&apos;d earn
      </label>
      <output htmlFor="corner-buyers" aria-live="polite" className="mt-1 block font-heading text-6xl leading-none text-white">
        {formatCents(share * buyers)}
      </output>
      <input
        id="corner-buyers"
        type="range"
        min={1}
        max={MAX_BUYERS}
        value={buyers}
        onChange={(event) => setBuyers(Number(event.target.value))}
        className="mt-4 h-8 w-full cursor-pointer accent-ignition"
      />
      <p className="mt-2 text-sm text-neutral-300">
        An example, not a promise. It uses today&apos;s lowest tee price of {formatCents(teePrice)}. You earn slightly less when
        buyers use your {OWNER_LINK_PERCENT}% off link.
      </p>
    </div>
  );
}

export function HowListingWorks({ teePrice, onClose }: { teePrice: number | null; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    const { style } = document.documentElement;
    const previous = style.overflow;
    style.overflow = "hidden";
    return () => {
      style.overflow = previous;
    };
  }, []);

  const close = () => dialog.current?.close();

  return (
    <dialog
      ref={dialog}
      aria-labelledby="how-listing-works-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      className="mx-0 mb-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto overscroll-contain border-t border-border bg-obsidian p-0 font-body text-white backdrop:bg-void/80 sm:m-auto sm:max-w-[820px] sm:border"
    >
      <div className="px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-5 sm:px-8 sm:pb-8 sm:pt-7">
        <div className="flex items-start justify-between gap-4">
          <h2 id="how-listing-works-title" className="max-w-[14ch] font-heading text-[40px] uppercase leading-[0.95] sm:max-w-none sm:text-[52px]">
            Your car. Your design. <span className="text-ignition">Your cut of every sale.</span>
          </h2>
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center text-white hover:text-muted"
          >
            <X size={22} aria-hidden />
          </button>
        </div>
        <p className="mt-3 max-w-xl text-base text-neutral-300">
          Customer&apos;s Corner is built by owners. Put your build next to theirs, and let people who love the same car wear it.
        </p>

        <ol className="mt-7 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-4">
          <Step number={1} title="Design it" text="Your photo becomes artwork.">
            <Picture src={`${BUILDS}/nsx-before.jpg`} className="h-1/2" />
            <Picture src={`${BUILDS}/nsx-after.jpg`} className="h-1/2" />
          </Step>
          <Step number={2} title="List it" text="Pick what people can buy it on.">
            <Picture src={`${BUILDS}/nsx-after.jpg`} className="h-full" />
            <span aria-hidden className="absolute inset-x-0 bottom-0 flex flex-col gap-1 bg-void/85 p-2 text-xs text-white">
              {PRICES.slice(0, 3).map(({ label }) => (
                <span key={label} className="flex items-center gap-1.5">
                  <Check size={12} strokeWidth={3} className="text-ignition" />
                  {label}
                </span>
              ))}
            </span>
          </Step>
          <Step number={3} title="Share it" text="Send your link to friends, clubs and followers.">
            <span className="grid h-full grid-cols-2 grid-rows-2">
              {COMMUNITY.map((name) => (
                <Picture key={name} src={`${BUILDS}/${name}.jpg`} />
              ))}
            </span>
          </Step>
          <Step number={4} title={`Earn ${OWNER_SHARE_PERCENT}%`} text="You get a cut each time someone buys it.">
            <Picture src="/images/catalog/tee.webp" className="h-full" />
            {teePrice !== null && (
              <span aria-hidden className="absolute bottom-2 right-2 bg-white px-2 py-1 font-heading text-xl leading-none text-void">
                +{formatCents(Math.floor((teePrice * OWNER_SHARE_PERCENT) / 100))}
              </span>
            )}
          </Step>
        </ol>

        {teePrice !== null && <Calculator teePrice={teePrice} />}

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="border border-border bg-carbon p-5">
            <h3 className="font-heading text-2xl uppercase leading-none">Get paid</h3>
            <p className="mt-2 text-sm text-neutral-300">Money to your PayPal at the start of the month, once {OWNER_MINIMUM_PAYOUT} is ready.</p>
          </div>
          <div className="border border-border bg-carbon p-5">
            <h3 className="font-heading text-2xl uppercase leading-none">Save on your next order</h3>
            <p className="mt-2 text-sm text-neutral-300">Take the same {OWNER_SHARE_PERCENT}% as store credit instead. No minimum.</p>
          </div>
        </div>

        <h3 className="mt-8 font-heading text-2xl uppercase leading-none">What it costs</h3>
        <dl className="mt-3 divide-y divide-border border-y border-border text-sm">
          {PRICES.map(({ label, cents }) => (
            <div key={label} className="flex justify-between gap-4 py-2.5">
              <dt>{label}</dt>
              <dd className="font-mono">{formatCents(cents)}</dd>
            </div>
          ))}
        </dl>

        <ul className="mt-5 list-disc space-y-1.5 pl-5 text-sm text-neutral-300 marker:text-ignition">
          <li>You pay once for each design. There are no monthly fees.</li>
          <li>The page shows your artwork, your car&apos;s details, your first name and your Instagram if you add it. We never show your photo.</li>
          <li>You can take your design down at any time.</li>
          <li>
            Earnings are ready {OWNER_PAYABLE_DAYS} days after a sale is delivered. Refunds and your own orders don&apos;t count, and we can&apos;t say how many
            people will buy.
          </li>
        </ul>

        <button
          type="button"
          onClick={close}
          className="mt-7 flex min-h-[52px] w-full items-center justify-center bg-ignition px-6 font-sub text-base font-bold uppercase tracking-widest text-white hover:bg-ignition/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          Got it
        </button>
      </div>
    </dialog>
  );
}
