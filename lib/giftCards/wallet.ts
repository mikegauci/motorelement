import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { z } from "zod";
import { hasGiftCardSecret, signGiftCardWallet } from "./codes";

const COOKIE = "me_gift_cards";
const MAX_AGE_SEC = 30 * 24 * 60 * 60;

const walletSchema = z.object({
  cards: z.array(z.uuid()).min(1).max(5),
  code: z.string().max(100).nullable().optional(),
  email: z.string().max(320).optional(),
  orderId: z.uuid().optional(),
});

export type GiftCardWallet = z.infer<typeof walletSchema>;

function sealWallet(wallet: GiftCardWallet) {
  const payload = Buffer.from(JSON.stringify(wallet)).toString("base64url");
  return `${payload}.${signGiftCardWallet(payload)}`;
}

function openWallet(value: string | undefined): GiftCardWallet | null {
  if (!value || !hasGiftCardSecret()) return null;
  const [payload, signature, extra] = value.split(".");
  if (!payload || !signature || extra !== undefined) return null;
  const expected = Buffer.from(signGiftCardWallet(payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const parsed = walletSchema.safeParse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
  return parsed.success ? parsed.data : null;
}

export async function readWallet(): Promise<GiftCardWallet | null> {
  return openWallet((await cookies()).get(COOKIE)?.value);
}

export function withWallet<T extends NextResponse>(response: T, wallet: GiftCardWallet | null): T {
  if (!wallet) {
    response.cookies.delete(COOKIE);
    return response;
  }
  response.cookies.set(COOKIE, sealWallet(wallet), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SEC,
  });
  return response;
}
