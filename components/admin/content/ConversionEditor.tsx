"use client";

import type { ContentData } from "@/lib/content/schemas";
import type { RecentOrderToast } from "@/lib/conversion/recentOrders";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { labelClass } from "@/components/admin/ui/classes";
import { EditorCard, SaveBar, Toggle, useContentEditor } from "./fields";

export function ConversionEditor({
  initial,
  toasts,
  percentOff,
  days,
}: {
  initial: ContentData<"conversion">;
  toasts: RecentOrderToast[];
  percentOff: number;
  days: number;
}) {
  const { value, update, dirty, pending, save } = useContentEditor("conversion", initial);

  return (
    <div className="flex flex-col gap-6">
      <EditorCard title="First-order popup">
        <div className="flex flex-wrap items-center gap-4">
          <Toggle
            label="Show the popup"
            checked={value.firstOrderPopup}
            onChange={(firstOrderPopup) => update({ firstOrderPopup })}
          />
          <StatusBadge tone={value.firstOrderPopup ? "success" : "neutral"}>
            {value.firstOrderPopup ? "On" : "Off"}
          </StatusBadge>
        </div>
        <p className="font-body text-xs text-muted">
          Shown once per visitor after 15 seconds or on exit intent (desktop), never on cart, checkout, account
          or order pages, and never to signed-in customers with a paid order. Signups get a unique {percentOff}%
          single-use Stripe code for a first order, valid {days} days, and join the Resend &ldquo;First-order
          popup&rdquo; segment. These codes are hidden from the Discounts list.
        </p>
      </EditorCard>

      <EditorCard title="Recently ordered toasts">
        <div className="flex flex-wrap items-center gap-4">
          <Toggle
            label="Show recent-order toasts"
            checked={value.recentOrderToasts}
            onChange={(recentOrderToasts) => update({ recentOrderToasts })}
          />
          <StatusBadge tone={!value.recentOrderToasts ? "neutral" : toasts.length > 0 ? "success" : "warning"}>
            {!value.recentOrderToasts ? "Off" : toasts.length > 0 ? `${toasts.length} ready` : "No eligible orders"}
          </StatusBadge>
        </div>
        <p className="font-body text-xs text-muted">
          Up to 3 per visit, every ~25 seconds, on the homepage and product pages. Built from real paid web
          orders from the last 3 days; if there are none, from paid web and Etsy orders from the last 30 days.
          Cancelled, refunded, failed and test orders are never shown. Only first name, city and product are
          used. The list refreshes about every 10 minutes.
        </p>
        <div className="flex flex-col gap-2">
          <p className={labelClass}>What visitors can see</p>
          {toasts.length === 0 ? (
            <p className="font-body text-sm text-muted">Nothing to show yet.</p>
          ) : (
            <ul className="flex flex-col gap-1 font-body text-sm text-white">
              {toasts.map((toast) => (
                <li key={toast.key}>
                  {toast.firstName ?? "Someone"} in {toast.place} ordered a {toast.product}
                </li>
              ))}
            </ul>
          )}
        </div>
      </EditorCard>

      <SaveBar dirty={dirty} pending={pending} onSave={save} />
    </div>
  );
}
