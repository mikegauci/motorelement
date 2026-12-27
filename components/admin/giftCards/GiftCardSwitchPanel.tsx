"use client";

import { useActionState, useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { setGiftCardSalesAction, setGiftCardSpendingAction } from "@/app/(admin)/admin/gift-cards/actions";
import { setCustomersCornerAction } from "@/app/(admin)/admin/customers-corner/listings/actions";
import { setCreatorsAction } from "@/app/(admin)/admin/creators/actions";
import { setGiftRemindersAction } from "@/app/(admin)/admin/gift-reminders/actions";
import { setSharingAction } from "@/app/(admin)/admin/shared-designs/actions";
import { setReferralsAction } from "@/app/(admin)/admin/referrals/actions";
import { FormMessage, SubmitButton } from "@/components/admin/ui/Form";
import { Modal } from "@/components/admin/ui/Modal";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { buttonClass } from "@/components/admin/ui/classes";
import { useFormResult } from "@/components/admin/ui/useFormResult";
import { formatDateTime } from "@/components/admin/orders/format";
import type { FormState } from "@/lib/admin/action";
import { CORNER_PATH } from "@/lib/customersCorner/path";
import { CREATORS_PATH } from "@/lib/creators/terms";
import { GIFT_CARDS_PATH } from "@/lib/giftCards/options";
import type { GiftCardSwitch } from "@/lib/giftCards/sales";
import { GIFTS_PATH } from "@/lib/shop/giftIdeas";

const SWITCHES = {
  sales: {
    title: "Gift card sales",
    action: setGiftCardSalesAction,
    path: GIFT_CARDS_PATH,
    link: "View page",
    on: "Customers can buy gift cards.",
    off: "Only signed-in staff can see the page. A purchase there takes a real payment on the live site.",
    turnOff:
      "The page and its links disappear for customers. A checkout already open can still be paid, and scheduled cards still go out.",
    turnOn: "Customers will be able to buy gift cards straight away.",
  },
  spending: {
    title: "Gift card spending",
    action: setGiftCardSpendingAction,
    path: "/cart",
    link: "View cart",
    on: "Customers can pay with gift cards and store credit in the cart.",
    off: "Only signed-in staff see the gift card field in the cart. An order there is a real order on the live site.",
    turnOff:
      "The gift card field disappears for customers. Checkouts already open can still be paid, and balances stay safe.",
    turnOn: "Customers will be able to pay with gift cards and store credit straight away.",
  },
  referrals: {
    title: "Refer a friend",
    action: setReferralsAction,
    path: "/account",
    link: "View account",
    on: "Customers can share their link and earn store credit.",
    off: "Only signed-in staff see referral links and can use them. Invite emails don't go out.",
    turnOff:
      "Links stop working for new friends and invite emails stop. Codes already sent still work, and credit already promised is still paid.",
    turnOn:
      "Paying customers will see their link straight away and get one invite email 7 days after delivery. Friends get codes, and customers earn credits.",
  },
  creators: {
    title: "Creator programme",
    action: setCreatorsAction,
    path: CREATORS_PATH,
    link: "View page",
    on: "Anyone can apply, and the page is linked in the footer.",
    off: "Only signed-in staff can see the page and apply. Codes of approved creators still work.",
    turnOff:
      "The page disappears and applications stop. Codes and links of approved creators keep working, so pause a creator to stop theirs.",
    turnOn: "The page is linked in the footer and anyone can apply straight away.",
  },
  reminders: {
    title: "Gift reminders",
    action: setGiftRemindersAction,
    path: `${GIFTS_PATH}#reminders`,
    link: "View page",
    on: "Customers can sign up on the gift page, and reminders are sent every day from 14:00 UTC.",
    off: "Only signed-in staff see the sign-up form, and no reminders are sent.",
    turnOff:
      "The form disappears for customers and reminders stop going out. Saved dates are kept, and people can still change or stop them.",
    turnOn: "Customers will see the sign-up form straight away, and reminders that are due start going out.",
  },
  sharing: {
    title: "Share my artwork",
    action: setSharingAction,
    path: "/products",
    link: "View products",
    on: "Customers can share finished artwork from the product page, their orders and the review email.",
    off: "Only signed-in staff see the share button. Links already made keep working.",
    turnOff: "The share button disappears for customers. Links already made keep working until they are removed.",
    turnOn: "Customers will see the share button under their finished design straight away.",
  },
  corner: {
    title: "Customer's Corner shop",
    action: setCustomersCornerAction,
    path: CORNER_PATH,
    link: "View page",
    on: "Anyone can browse listed designs, and the page is linked in the menu.",
    off: "Only signed-in staff see listed designs. Customers see the gallery.",
    turnOff: "Listed designs disappear for customers, and the gallery comes back. Listings are kept.",
    turnOn:
      "Buying isn't built yet, so keep this off for now. Turning it on shows every live design to customers and search engines straight away.",
  },
} as const;

function SwitchForm({
  name,
  enabled,
  onDone,
}: {
  name: keyof typeof SWITCHES;
  enabled: boolean;
  onDone: () => void;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(SWITCHES[name].action, null);
  useFormResult(state, onDone);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="enabled" value={String(!enabled)} />
      <FormMessage state={state} />
      <div className="flex justify-end">
        <SubmitButton variant={enabled ? "danger" : "primary"}>{enabled ? "Turn off" : "Turn on"}</SubmitButton>
      </div>
    </form>
  );
}

export function GiftCardSwitchPanel({
  name,
  setting,
  spendingEnabled = true,
}: {
  name: keyof typeof SWITCHES;
  setting: GiftCardSwitch;
  spendingEnabled?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const done = useCallback(() => {
    setOpen(false);
    router.refresh();
  }, [router]);
  const copy = SWITCHES[name];

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border border-border bg-obsidian p-4">
      <div className="min-w-0 font-body text-sm text-muted">
        <p className="flex flex-wrap items-center gap-2 text-white">
          {copy.title}
          <StatusBadge tone={setting.enabled ? "success" : "neutral"}>{setting.enabled ? "On" : "Off"}</StatusBadge>
        </p>
        <p className="mt-1">
          {setting.enabled ? copy.on : copy.off}
          {setting.updatedBy && ` Changed by ${setting.updatedBy}, ${formatDateTime(setting.updatedAt)}.`}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href={copy.path} target="_blank" className={buttonClass.secondary}>
          {copy.link}
        </Link>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={setting.enabled ? buttonClass.danger : buttonClass.primary}
        >
          {setting.enabled ? "Turn off" : "Turn on"}
        </button>
      </div>
      <Modal
        open={open}
        onClose={close}
        title={`${setting.enabled ? "Turn off" : "Turn on"} ${name}`}
        description={
          setting.enabled
            ? copy.turnOff
            : `${copy.turnOn}${spendingEnabled ? "" : " Gift card spending is still off, so turn that on first or they can't use them."}`
        }
      >
        <SwitchForm name={name} enabled={setting.enabled} onDone={done} />
      </Modal>
    </div>
  );
}
