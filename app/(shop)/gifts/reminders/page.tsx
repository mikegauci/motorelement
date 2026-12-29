import { renderTime } from "@/lib/renderTime";
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { ManageReminders, type ReminderItem } from "@/components/shop/gifts/ManageReminders";
import {
  formatReminderDay,
  isHoliday,
  nextOccurrence,
  nextReminderDay,
  OCCASION_LABELS,
  utcDay,
} from "@/lib/giftReminders/dates";
import { verifyReminderToken } from "@/lib/giftReminders/links";
import { getReminderSubscriber, type SavedReminderDate } from "@/lib/giftReminders/subscribers";
import { GIFTS_PATH } from "@/lib/shop/giftIdeas";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Your gift reminders | Motor Element",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

function toItem(date: SavedReminderDate, today: string): ReminderItem {
  const day = isHoliday(date.occasion)
    ? `Next on ${formatReminderDay(nextOccurrence(date, today), "short")}`
    : date.month === 2 && date.day === 29
      ? "February 29 (February 28 in other years)"
      : formatReminderDay(`2000-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`, "yearly");
  const next = date.confirmed_at
    ? `. Next email around ${formatReminderDay(nextReminderDay(date, date.confirmed_at, today), "short")}`
    : "";
  return {
    id: date.id,
    title: date.label ?? OCCASION_LABELS[date.occasion],
    detail: `${date.label ? `${OCCASION_LABELS[date.occasion]}, ` : ""}${day}${next}`,
    confirmed: Boolean(date.confirmed_at),
    occasion: date.occasion,
    edit: isHoliday(date.occasion)
      ? null
      : { occasion: date.occasion, month: date.month!, day: date.day!, label: date.label ?? "" },
  };
}

export default async function RemindersPage({
  searchParams,
}: {
  searchParams: Promise<{ t?: string | string[] }>;
}) {
  const token = (await searchParams).t;
  const id = verifyReminderToken(token);
  const subscriber = id ? await getReminderSubscriber(id) : null;

  if (!subscriber || typeof token !== "string") {
    return (
      <div className="mx-auto max-w-2xl px-6 py-16 md:py-24">
        <h1 className="font-heading text-[44px] leading-none text-white md:text-display">This link has expired</h1>
        <p className="mt-6 text-white/80">
          The reminders were stopped, weren&apos;t confirmed in time, or the link is incomplete. You can sign up again on
          the gift page.
        </p>
        <Link href={`${GIFTS_PATH}#reminders`} className="mt-8 inline-block">
          <Button size="lg">See gift ideas</Button>
        </Link>
      </div>
    );
  }

  const today = utcDay(renderTime());
  const items = subscriber.dates
    .map((date) => ({ item: toItem(date, today), next: nextOccurrence(date, today) }))
    .sort((a, b) => a.next.localeCompare(b.next) || a.item.id.localeCompare(b.item.id))
    .map(({ item }) => item);

  return (
    <div className="mx-auto max-w-3xl px-6 py-12 md:py-20">
      <h1 className="font-heading text-[44px] leading-none text-white md:text-display">Your gift reminders</h1>
      <p className="mt-4 text-white/80">
        For <span className="break-all text-white">{subscriber.email}</span>. We email you 21 and 10 days before each
        date, every year.
      </p>
      <ManageReminders token={token} items={items} />
    </div>
  );
}
