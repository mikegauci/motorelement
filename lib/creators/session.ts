import { cache } from "react";
import { staffSession } from "@/lib/auth/admin";
import { isAdminUser } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { findCreatorByEmail, type DashboardCreator } from "./creators";

const PASSWORD = "password";

export async function provenEmail(): Promise<string | null> {
  const client = await createClient();
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user?.email || !user.email_confirmed_at) return null;
  if (isAdminUser(user)) return (await staffSession()) ? user.email : null;
  const { data } = await client.auth.getClaims();
  const claims = data?.claims;
  const methods = (claims?.amr ?? []).map((entry) => (typeof entry === "string" ? entry : entry.method));
  if (claims?.sub !== user.id || methods.length === 0 || methods.includes(PASSWORD)) return null;
  return user.email;
}

export const signedInCreator = cache(async (): Promise<DashboardCreator | null> => {
  const email = await provenEmail();
  return email ? findCreatorByEmail(email) : null;
});
