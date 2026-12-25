"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  CONFIRM_WITHIN_DAYS,
  HOLIDAYS,
  MAX_DATES_PER_REQUEST,
  OCCASION_LABELS,
  type Occasion,
} from "@/lib/giftReminders/dates";
import { EMPTY_DATE, PersonalDateFields, type PersonalDate } from "./PersonalDateFields";

type Row = PersonalDate & { key: number };

const legendClass = "font-heading text-2xl text-white";
const chipClass =
  "flex min-h-11 cursor-pointer items-center border border-border bg-carbon px-4 font-sub text-base font-bold text-white transition-colors hover:border-white/40 has-[:checked]:border-ignition has-[:checked]:bg-ignition/15 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-white";

export function ReminderForm() {
  const [holidays, setHolidays] = useState<Occasion[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const nextKey = useRef(1);
  const total = holidays.length + rows.length;

  function toggle(occasion: Occasion) {
    setHolidays((current) =>
      current.includes(occasion) ? current.filter((item) => item !== occasion) : [...current, occasion]
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (status === "sending") return;
    if (total === 0) {
      setError("Pick at least one date.");
      return;
    }
    setStatus("sending");
    setError(null);
    try {
      const response = await fetch("/api/gift-reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          website,
          dates: [
            ...holidays.map((occasion) => ({ occasion })),
            ...rows.map(({ occasion, month, day, label }) => ({ occasion, month, day, label })),
          ],
        }),
      });
      if (response.ok) {
        setStatus("sent");
        return;
      }
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      setError(result.error ?? "Something went wrong. Please try again.");
    } catch {
      setError("Something went wrong. Check your connection and try again.");
    }
    setStatus("idle");
  }

  if (status === "sent") {
    return (
      <div role="status" className="border border-border bg-obsidian p-6 md:p-8">
        <h3 className="font-heading text-3xl text-white">Check your inbox</h3>
        <p className="mt-3 max-w-xl leading-relaxed text-white/80">
          We sent a link to <span className="ph-no-capture break-all text-white">{email}</span>. Open it within{" "}
          {CONFIRM_WITHIN_DAYS} days and confirm your dates, or the reminders won&apos;t start. Can&apos;t see it? Check
          your spam folder.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="ph-no-capture flex min-w-0 flex-col gap-10">
      <fieldset className="min-w-0">
        <legend className={legendClass}>Holidays</legend>
        <div className="mt-4 flex flex-wrap gap-3">
          {HOLIDAYS.map((occasion) => (
            <label key={occasion} className={chipClass}>
              <input
                type="checkbox"
                className="sr-only"
                checked={holidays.includes(occasion)}
                onChange={() => toggle(occasion)}
              />
              {OCCASION_LABELS[occasion]}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="min-w-0">
        <legend className={legendClass}>Birthdays and other dates</legend>
        {rows.length > 0 && (
          <ul className="mt-4 space-y-4">
            {rows.map((row, index) => (
              <li key={row.key} className="border border-border bg-obsidian p-4">
                <PersonalDateFields
                  value={row}
                  onChange={(value) =>
                    setRows((current) => current.map((item) => (item.key === row.key ? { ...value, key: row.key } : item)))
                  }
                />
                <button
                  type="button"
                  onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}
                  className="mt-3 flex min-h-11 items-center gap-2 text-sm text-white/70 hover:text-white"
                >
                  <X size={16} aria-hidden /> Remove date {index + 1}
                </button>
              </li>
            ))}
          </ul>
        )}
        {total < MAX_DATES_PER_REQUEST && (
          <button
            type="button"
            onClick={() => setRows((current) => [...current, { ...EMPTY_DATE, key: nextKey.current++ }])}
            className="mt-4 flex min-h-11 items-center gap-2 border border-border bg-carbon px-4 font-sub text-base font-bold text-white transition-colors hover:border-white/40"
          >
            <Plus size={18} aria-hidden /> Add a {rows.length ? "date" : "birthday or date"}
          </button>
        )}
      </fieldset>

      <div>
        <label htmlFor="reminder-email" className={legendClass}>
          Your email
        </label>
        <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_auto]">
          <input
            id="reminder-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            required
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            className="w-full min-w-0 border border-border bg-carbon px-4 py-4 text-base text-white outline-none placeholder:text-muted focus:border-ignition"
          />
          <Button type="submit" size="lg" disabled={status === "sending"}>
            {status === "sending" ? "Sending…" : "Remind me"}
          </Button>
        </div>
        <input
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(event) => setWebsite(event.target.value)}
          className="hidden"
          aria-hidden="true"
        />
        {error && (
          <p role="alert" className="mt-3 text-sm text-redline">
            {error}
          </p>
        )}
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-white/60">
          We&apos;ll email you 21 and 10 days before each date, every year, with gift ideas from our shop. You confirm by
          email first, and every reminder has a link to change or stop them. This doesn&apos;t add you to our marketing
          list. See our{" "}
          <Link href="/privacy" className="underline underline-offset-2 hover:text-white">
            privacy policy
          </Link>
          .
        </p>
      </div>
    </form>
  );
}
