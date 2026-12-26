"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { HOLIDAYS, MAX_DATES, OCCASION_LABELS, type Occasion } from "@/lib/giftReminders/dates";
import { EMPTY_DATE, PersonalDateFields, type PersonalDate } from "./PersonalDateFields";

export interface ReminderItem {
  id: string;
  title: string;
  detail: string;
  confirmed: boolean;
  occasion: Occasion;
  edit: PersonalDate | null;
}

type Change =
  | { action: "confirm" | "stop" }
  | { action: "remove"; id: string }
  | { action: "save"; id: string | null; date: Partial<PersonalDate> & { occasion: Occasion } };

const textButton =
  "min-h-11 px-1 text-sm text-white/80 underline underline-offset-4 hover:text-white disabled:opacity-50";

function DateForm({
  initial,
  busy,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: PersonalDate;
  busy: boolean;
  submitLabel: string;
  onSubmit: (value: PersonalDate) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initial);
  function submit(event: FormEvent) {
    event.preventDefault();
    onSubmit(value);
  }
  return (
    <form onSubmit={submit}>
      <PersonalDateFields value={value} onChange={setValue} />
      <div className="mt-4 flex items-center gap-4">
        <Button type="submit" disabled={busy}>
          {submitLabel}
        </Button>
        <button type="button" onClick={onCancel} className={textButton}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export function ManageReminders({ token, items }: { token: string; items: ReminderItem[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  const [stopped, setStopped] = useState(false);

  const pending = items.filter((item) => !item.confirmed);
  const confirmed = items.filter((item) => item.confirmed);
  const holidaysLeft = HOLIDAYS.filter((occasion) => !items.some((item) => item.occasion === occasion));

  async function send(change: Change, done: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/gift-reminders/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, ...change }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(result.error);
      if (change.action === "stop") {
        setStopped(true);
        return;
      }
      setEditing(null);
      setNotice(done);
      router.refresh();
    } catch (failure) {
      setError((failure instanceof Error && failure.message) || "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (stopped) {
    return (
      <div role="status" className="mt-8 border border-border bg-obsidian p-6">
        <h2 className="font-heading text-3xl text-white">Reminders stopped</h2>
        <p className="mt-3 text-white/80">
          We deleted your dates and your email address from the reminder list. You won&apos;t get any more reminders.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-8 flex flex-col gap-10">
      <div aria-live="polite" className="empty:hidden">
        {notice && <p className="border border-emerald-500/40 bg-emerald-900/20 px-4 py-3 text-sm text-emerald-200">{notice}</p>}
        {error && <p className="border border-redline/40 bg-redline/10 px-4 py-3 text-sm text-red-200">{error}</p>}
      </div>

      {pending.length > 0 && (
        <section className="border border-ignition bg-obsidian p-6">
          <h2 className="font-heading text-3xl text-white">Confirm these dates</h2>
          <p className="mt-2 text-sm text-white/70">Reminders for these don&apos;t start until you confirm.</p>
          <ul className="mt-4 divide-y divide-border border-y border-border">
            {pending.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <p className="break-words text-white">{item.title}</p>
                  <p className="text-sm text-white/60">{item.detail}</p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => send({ action: "remove", id: item.id }, `${item.title} removed.`)}
                  className={textButton}
                  aria-label={`Remove ${item.title}`}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <Button
            size="lg"
            className="mt-6 w-full sm:w-auto"
            disabled={busy}
            onClick={() => send({ action: "confirm" }, "Confirmed. We'll email you before each date.")}
          >
            Confirm {pending.length === 1 ? "this date" : `${pending.length} dates`}
          </Button>
        </section>
      )}

      <section>
        <h2 className="font-heading text-3xl text-white">Your dates</h2>
        {confirmed.length === 0 ? (
          <p className="mt-3 text-white/70">
            {pending.length ? "Nothing confirmed yet." : "You have no dates. Add one below, or close this page and we'll delete your email address within a day."}
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-border border-y border-border">
            {confirmed.map((item) => (
              <li key={item.id} className="py-4">
                {editing === item.id && item.edit ? (
                  <DateForm
                    initial={item.edit}
                    busy={busy}
                    submitLabel="Save"
                    onCancel={() => setEditing(null)}
                    onSubmit={(date) => send({ action: "save", id: item.id, date }, "Date saved.")}
                  />
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-x-4">
                    <div className="min-w-0">
                      <p className="break-words text-white">{item.title}</p>
                      <p className="text-sm text-white/60">{item.detail}</p>
                    </div>
                    <div className="flex gap-3">
                      {item.edit && (
                        <button
                          type="button"
                          onClick={() => setEditing(item.id)}
                          className={textButton}
                          aria-label={`Edit ${item.title}`}
                        >
                          Edit
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => send({ action: "remove", id: item.id }, `${item.title} removed.`)}
                        className={textButton}
                        aria-label={`Remove ${item.title}`}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {items.length < MAX_DATES && (
        <section>
          <h2 className="font-heading text-3xl text-white">Add a date</h2>
          {holidaysLeft.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-3">
              {holidaysLeft.map((occasion) => (
                <button
                  key={occasion}
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    send({ action: "save", id: null, date: { occasion } }, `${OCCASION_LABELS[occasion]} added.`)
                  }
                  className="min-h-11 border border-border bg-carbon px-4 font-sub text-base font-bold text-white transition-colors hover:border-white/40 disabled:opacity-50"
                >
                  + {OCCASION_LABELS[occasion]}
                </button>
              ))}
            </div>
          )}
          <div className="mt-4">
            {editing === "new" ? (
              <DateForm
                initial={EMPTY_DATE}
                busy={busy}
                submitLabel="Add date"
                onCancel={() => setEditing(null)}
                onSubmit={(date) => send({ action: "save", id: null, date }, "Date added.")}
              />
            ) : (
              <Button variant="secondary" onClick={() => setEditing("new")}>
                Add a birthday or date
              </Button>
            )}
          </div>
        </section>
      )}

      <section className="border-t border-border pt-8">
        <h2 className="font-heading text-3xl text-white">Stop all reminders</h2>
        <p className="mt-2 text-sm text-white/70">This deletes your dates and your email address from the reminder list.</p>
        {stopping ? (
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <Button disabled={busy} onClick={() => send({ action: "stop" }, "")}>
              Yes, stop them all
            </Button>
            <button type="button" onClick={() => setStopping(false)} className={textButton}>
              Keep them
            </button>
          </div>
        ) : (
          <Button variant="outline" className="mt-4" onClick={() => setStopping(true)}>
            Stop all reminders
          </Button>
        )}
      </section>
    </div>
  );
}
