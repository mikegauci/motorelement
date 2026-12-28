"use server";

import { revalidatePath } from "next/cache";
import type { User } from "@supabase/supabase-js";
import { z } from "zod";
import { adminAction, adminFormAction, fail, ok } from "@/lib/admin/action";
import {
  addCustomerEvent,
  anonymiseCustomer,
  getCustomerSummary,
  normaliseTags,
  setMarketingConsent,
  updateCustomerName,
  updateCustomerTags,
} from "@/lib/supabase/queries/customers";
import { alertDueRefunds } from "@/lib/customersCorner/listingFees";
import { closeListingCheckouts } from "@/lib/customersCorner/ownerDesigns";
import { captureServerError } from "@/lib/observability/server";
import { cancelScheduledMarketing, liftMarketingSuppression } from "@/lib/marketing/suppression";

function adminEmail(user: User) {
  return user.email ?? user.id;
}

function revalidateCustomer(id: string) {
  revalidatePath("/admin/customers");
  revalidatePath(`/admin/customers/${id}`);
}

const customerId = z.uuid();

export const updateCustomerAction = adminFormAction(
  "updateCustomer",
  z.object({
    id: customerId,
    name: z
      .string()
      .trim()
      .min(1, "Name is required.")
      .max(120, "Keep it under 120 characters."),
  }),
  async ({ id, name }) => {
    const { error } = await updateCustomerName(id, name);
    if (error) return fail(error);
    revalidateCustomer(id);
    return ok(undefined, "Customer updated");
  }
);

export const setCustomerTagsAction = adminAction(
  "setCustomerTags",
  z.object({
    id: customerId,
    tags: z.array(z.string().max(64)).max(40),
  }),
  async ({ id, tags }, { user }) => {
    const next = normaliseTags(tags);
    const { data, error } = await updateCustomerTags(id, next);
    if (error || !data) return fail(error ?? "Couldn't save tags.");

    const added = data.after.filter((tag) => !data.before.includes(tag));
    const removed = data.before.filter((tag) => !data.after.includes(tag));
    if (added.length || removed.length) {
      await addCustomerEvent({
        customerId: id,
        type: "tags_changed",
        message: [
          added.length ? `Added ${added.join(", ")}` : null,
          removed.length ? `Removed ${removed.join(", ")}` : null,
        ]
          .filter(Boolean)
          .join(" · "),
        data: { admin: adminEmail(user), added, removed },
      });
    }
    revalidateCustomer(id);
    return ok(next, "Tags saved");
  }
);

export const setCustomerConsentAction = adminFormAction(
  "setCustomerConsent",
  z.object({
    id: customerId,
    consent: z.enum(["yes", "no"]),
    reason: z
      .string()
      .trim()
      .min(3, "Say why, for the consent record.")
      .max(500, "Keep it under 500 characters."),
  }),
  async ({ id, consent, reason }, { user }) => {
    const granted = consent === "yes";
    const { data, error } = await setMarketingConsent(id, granted, "admin");
    if (error) return fail(error);
    if (!data?.changed) {
      return fail(granted ? "Consent is already granted." : "Consent is already off.");
    }
    const { data: customer } = await getCustomerSummary(id);
    if (customer?.email) {
      if (granted) await liftMarketingSuppression(customer.email, "admin");
      else await cancelScheduledMarketing(customer.email, "consent_withdrawn");
    }
    await addCustomerEvent({
      customerId: id,
      type: granted ? "consent_granted" : "consent_revoked",
      message: `${granted ? "Marketing consent recorded" : "Marketing consent withdrawn"} by admin: ${reason}`,
      data: { admin: adminEmail(user), source: "admin", reason },
    });
    revalidateCustomer(id);
    return ok(undefined, granted ? "Consent recorded" : "Consent withdrawn");
  }
);

export const addCustomerNoteAction = adminFormAction(
  "addCustomerNote",
  z.object({
    customerId,
    note: z.string().trim().min(1, "Write a note.").max(2000, "Keep it under 2000 characters."),
  }),
  async ({ customerId: id, note }, { user }) => {
    const { data: customer } = await getCustomerSummary(id);
    if (!customer) return fail("Customer not found.");
    if (customer.anonymisedAt) return fail("This customer was anonymised.");
    const { error } = await addCustomerEvent({
      customerId: id,
      type: "note",
      message: note,
      data: { admin: adminEmail(user) },
    });
    if (error) return fail(error);
    revalidateCustomer(id);
    return ok(undefined, "Note added");
  }
);

export const anonymiseCustomerAction = adminFormAction(
  "anonymiseCustomer",
  z.object({
    id: customerId,
    confirmEmail: z.string().trim().toLowerCase().min(1, "Type the customer's email."),
  }),
  async ({ id, confirmEmail }, { user }) => {
    const { data: customer, error: readError } = await getCustomerSummary(id);
    if (readError) return fail(readError);
    if (!customer) return fail("Customer not found.");
    if (customer.anonymisedAt) return fail("Already anonymised.");
    if (confirmEmail !== customer.email.toLowerCase()) {
      return fail("The email doesn't match.", { confirmEmail: ["Type the email exactly."] });
    }

    await closeListingCheckouts(id).catch((failure) =>
      captureServerError(failure, "customers_corner", { step: "anonymise_checkouts" })
    );
    const { error } = await anonymiseCustomer(id, adminEmail(user));
    if (error?.includes("corner_payout_open")) {
      return fail("They have an open Customer's Corner payout. Mark it as paid or cancel it first.");
    }
    if (error) return fail(`Anonymise failed: ${error.slice(0, 200)}`);
    await alertDueRefunds().catch((failure) =>
      captureServerError(failure, "customers_corner", { step: "anonymise_refunds" })
    );
    revalidateCustomer(id);
    revalidatePath("/admin/orders");
    revalidatePath("/admin/messages");
    return ok(undefined, "Customer anonymised");
  }
);
