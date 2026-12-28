"use client";

import { useId, useState } from "react";
import dynamic from "next/dynamic";
import { CORNER_BRANDS } from "@/lib/customersCorner/brands";
import type { ListingProblems } from "@/lib/customersCorner/details";
import { LISTING_FEES, listingFeeCents, sortedTypes, type ListingChoice } from "@/lib/customersCorner/fees";
import { LISTING_TYPE_LABELS, LISTING_TYPES, type ListingType } from "@/lib/customersCorner/path";
import { formatCents } from "@/lib/shop/upsells";

const HowListingWorks = dynamic(() => import("./HowListingWorks").then((module) => module.HowListingWorks), { ssr: false });

export type ListingDraft = ListingChoice & { agreed: boolean };

export const EMPTY_LISTING: ListingDraft = {
  brand: "",
  model: "",
  year: "",
  first_name: "",
  instagram: "",
  product_types: [],
  agreed: false,
};

const inputClass =
  "mt-1.5 h-12 w-full border border-border bg-obsidian px-3 font-body text-base text-white placeholder:text-muted focus:border-ignition focus:outline-none aria-[invalid=true]:border-redline";

type TextKey = "model" | "year" | "first_name" | "instagram";

export function ListingFields({
  draft,
  onChange,
  problems,
  openTypes = LISTING_TYPES,
  paid = 0,
  withDetails = true,
  teePrice,
}: {
  draft: ListingDraft;
  onChange: (draft: ListingDraft) => void;
  problems: ListingProblems | null;
  openTypes?: readonly ListingType[];
  paid?: number;
  withDetails?: boolean;
  teePrice: number | null;
}) {
  const id = useId();
  const [explaining, setExplaining] = useState(false);
  const types = draft.product_types;
  const chosen = types.length > 0;
  const all = openTypes.every((type) => types.includes(type));
  const allCents = listingFeeCents(openTypes, paid);

  const pick = (next: readonly string[]) => onChange({ ...draft, product_types: sortedTypes(next) });
  const toggle = (type: ListingType, on: boolean) => pick(on ? [...types, type] : types.filter((entry) => entry !== type));

  const errorFor = (key: keyof ListingProblems) =>
    problems?.[key] && (
      <p id={`${id}-${key}-error`} className="mt-1.5 text-sm text-redline">
        {problems[key]}
      </p>
    );

  const described = (key: keyof ListingProblems) =>
    problems?.[key] ? { "aria-invalid": true, "aria-describedby": `${id}-${key}-error` } : {};

  const field = (key: TextKey, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <div>
      <label htmlFor={`${id}-${key}`} className="text-sm text-white">
        {label}
      </label>
      <input
        id={`${id}-${key}`}
        value={draft[key]}
        onChange={(event) => onChange({ ...draft, [key]: event.target.value })}
        className={inputClass}
        {...described(key)}
        {...props}
      />
      {errorFor(key)}
    </div>
  );

  const option = (label: string, cents: number, checked: boolean, change: (on: boolean) => void, note?: string) => (
    <label
      key={label}
      className={`flex min-h-12 cursor-pointer items-center gap-3 border px-3 py-2.5 transition-colors ${
        checked ? "border-ignition bg-ignition/10" : "border-border hover:border-white/40"
      }`}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => change(event.target.checked)}
        className="h-5 w-5 shrink-0 accent-ignition"
      />
      <span className="min-w-0 flex-1 text-sm text-white">
        {label}
        {note && <span className="block text-sm text-neutral-400">{note}</span>}
      </span>
      <span className="font-mono text-sm text-white">{formatCents(cents)}</span>
    </label>
  );

  return (
    <div className="font-body">
      <fieldset>
        <legend className="sr-only">Where people can buy your design</legend>
        <div className="grid gap-2">
          {openTypes.map((type) =>
            option(LISTING_TYPE_LABELS[type], LISTING_FEES[type], types.includes(type), (on) => toggle(type, on))
          )}
          {openTypes.length > 1 &&
            option(
              openTypes.length === LISTING_TYPES.length ? "All three" : "Both",
              allCents,
              all,
              (on) => pick(on ? openTypes : []),
              allCents < listingFeeCents(openTypes.slice(1)) + LISTING_FEES[openTypes[0]] ? "Best price" : undefined
            )}
        </div>
        {errorFor("product_types")}
      </fieldset>
      <button
        type="button"
        onClick={() => setExplaining(true)}
        aria-haspopup="dialog"
        className="mt-3 inline-flex min-h-11 items-center text-sm text-white underline decoration-ignition underline-offset-4 hover:text-ignition"
      >
        How it works
      </button>

      {chosen && (
        <div className="mt-3 border-t border-border pt-5">
          {withDetails && (
            <>
              <p className="text-sm text-neutral-300">This is what people see on your design&apos;s page.</p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor={`${id}-brand`} className="text-sm text-white">
                    Car brand
                  </label>
                  <select
                    id={`${id}-brand`}
                    value={draft.brand}
                    onChange={(event) => onChange({ ...draft, brand: event.target.value })}
                    className={inputClass}
                    {...described("brand")}
                  >
                    <option value="">Choose a brand</option>
                    {CORNER_BRANDS.map(({ value, label }) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                  {errorFor("brand")}
                </div>
                {field("model", "Model", { placeholder: "Supra MK4", maxLength: 60, autoComplete: "off" })}
                {field("year", "Year (optional)", { placeholder: "1994", maxLength: 4, inputMode: "numeric", autoComplete: "off" })}
                {field("first_name", "Your first name", { maxLength: 40, autoComplete: "given-name" })}
                {field("instagram", "Instagram (optional)", {
                  placeholder: "@yourcar",
                  maxLength: 100,
                  autoCapitalize: "none",
                  autoComplete: "off",
                  spellCheck: false,
                })}
              </div>
            </>
          )}
          <label className={`flex cursor-pointer items-start gap-3 ${withDetails ? "mt-5" : ""}`}>
            <input
              type="checkbox"
              checked={draft.agreed}
              onChange={(event) => onChange({ ...draft, agreed: event.target.checked })}
              className="mt-0.5 h-5 w-5 shrink-0 accent-ignition"
              {...described("agreed")}
            />
            <span className="text-sm text-white">The photo is mine, and Motor Element can sell this design.</span>
          </label>
          {errorFor("agreed")}
          <p className="mt-4 flex justify-between gap-4 border-t border-border pt-4 text-sm text-white">
            <span>One-time listing fee</span>
            <span className="font-mono">{formatCents(listingFeeCents(types, paid))}</span>
          </p>
        </div>
      )}
      {explaining && <HowListingWorks teePrice={teePrice} onClose={() => setExplaining(false)} />}
    </div>
  );
}
