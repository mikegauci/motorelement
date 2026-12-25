"use client";

import { useId } from "react";
import { MAX_LABEL_LENGTH, OCCASION_LABELS, PERSONAL_OCCASIONS, type Occasion } from "@/lib/giftReminders/dates";

export interface PersonalDate {
  occasion: Occasion;
  month: number;
  day: number;
  label: string;
}

export const EMPTY_DATE: PersonalDate = { occasion: "birthday", month: 0, day: 0, label: "" };

const MONTHS = Array.from({ length: 12 }, (_, index) =>
  new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2000, index, 1)))
);
const labelClass = "font-sub text-sm font-bold uppercase tracking-widest text-white";
const fieldClass =
  "min-h-12 w-full min-w-0 border border-border bg-carbon px-3 text-base text-white outline-none transition-colors placeholder:text-muted focus:border-ignition md:text-sm";

function daysIn(month: number) {
  return month ? new Date(Date.UTC(2000, month, 0)).getUTCDate() : 31;
}

export function PersonalDateFields({ value, onChange }: { value: PersonalDate; onChange: (value: PersonalDate) => void }) {
  const id = useId();
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
      <div className="col-span-2 flex flex-col gap-2 sm:col-span-1">
        <label htmlFor={`${id}-occasion`} className={labelClass}>
          Occasion
        </label>
        <select
          id={`${id}-occasion`}
          value={value.occasion}
          onChange={(event) => onChange({ ...value, occasion: event.target.value as Occasion })}
          className={fieldClass}
        >
          {PERSONAL_OCCASIONS.map((occasion) => (
            <option key={occasion} value={occasion}>
              {OCCASION_LABELS[occasion]}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-month`} className={labelClass}>
          Month
        </label>
        <select
          id={`${id}-month`}
          required
          value={value.month || ""}
          onChange={(event) => {
            const month = Number(event.target.value);
            onChange({ ...value, month, day: value.day > daysIn(month) ? 0 : value.day });
          }}
          className={fieldClass}
        >
          <option value="">Month</option>
          {MONTHS.map((month, index) => (
            <option key={month} value={index + 1}>
              {month}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-day`} className={labelClass}>
          Day
        </label>
        <select
          id={`${id}-day`}
          required
          value={value.day || ""}
          onChange={(event) => onChange({ ...value, day: Number(event.target.value) })}
          className={fieldClass}
        >
          <option value="">Day</option>
          {Array.from({ length: daysIn(value.month) }, (_, index) => (
            <option key={index} value={index + 1}>
              {index + 1}
            </option>
          ))}
        </select>
      </div>
      <div className="col-span-2 flex flex-col gap-2 sm:col-span-1">
        <label htmlFor={`${id}-label`} className={labelClass}>
          Name{value.occasion !== "other" && " (optional)"}
        </label>
        <input
          id={`${id}-label`}
          type="text"
          autoComplete="off"
          required={value.occasion === "other"}
          maxLength={MAX_LABEL_LENGTH}
          value={value.label}
          onChange={(event) => onChange({ ...value, label: event.target.value })}
          placeholder="Dad's birthday"
          className={fieldClass}
        />
      </div>
    </div>
  );
}
