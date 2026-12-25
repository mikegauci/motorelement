import { z } from "zod";
import {
  isTimeZone,
  lastSendTime,
  MAX_GIFT_CARD_CENTS,
  MAX_MESSAGE_LENGTH,
  MAX_NAME_LENGTH,
  MIN_GIFT_CARD_CENTS,
} from "./options";

const NAME_CONTROLS = /[\p{Cc}\u2028\u2029\u200E\u200F\u202A-\u202E\u2066-\u2069\s]+/gu;
const MESSAGE_CONTROLS = /[^\P{Cc}\n]|[\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu;

function name(missing: string) {
  return z
    .string(missing)
    .max(1000, "This is too long.")
    .transform((value) => value.replace(NAME_CONTROLS, " ").trim())
    .pipe(z.string().min(1, missing).max(MAX_NAME_LENGTH, `Keep it under ${MAX_NAME_LENGTH} characters.`));
}

export const recipientEmailSchema = z
  .string("Enter an email address.")
  .trim()
  .toLowerCase()
  .max(254, "This email address is too long.")
  .pipe(z.email("Enter a valid email address."));

export const giftCardPurchaseSchema = z.object({
  amount: z
    .number("Choose an amount.")
    .int("Use whole dollars.")
    .min(MIN_GIFT_CARD_CENTS, "Choose an amount from $10 to $250.")
    .max(MAX_GIFT_CARD_CENTS, "Choose an amount from $10 to $250.")
    .multipleOf(100, "Use whole dollars."),
  recipientName: name("Enter the recipient's name."),
  recipientEmail: recipientEmailSchema,
  senderName: name("Enter your name."),
  message: z
    .string()
    .max(4000, "This message is too long.")
    .nullish()
    .transform((value) =>
      (value ?? "")
        .replace(/\r\n?|[\u2028\u2029]/g, "\n")
        .replace(MESSAGE_CONTROLS, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
    )
    .pipe(z.string().max(MAX_MESSAGE_LENGTH, `Keep it under ${MAX_MESSAGE_LENGTH} characters.`))
    .transform((value) => value || null),
  delivery: z
    .object({
      at: z.iso.datetime("Pick a valid date and time."),
      timeZone: z.string().max(64).refine(isTimeZone, "Your time zone wasn't recognised."),
    })
    .nullable()
    .refine((delivery) => !delivery || Date.parse(delivery.at) > Date.now(), "Pick a time in the future, or send it now.")
    .refine((delivery) => !delivery || Date.parse(delivery.at) <= lastSendTime().getTime(), "Pick a date within the next year."),
});

export type GiftCardPurchaseInput = z.output<typeof giftCardPurchaseSchema>;
