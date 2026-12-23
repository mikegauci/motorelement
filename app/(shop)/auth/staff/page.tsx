import { redirect } from "next/navigation";
import { identity } from "@/lib/auth/admin";
import { isAdminUser } from "@/lib/auth/roles";
import { staffDestination } from "@/lib/auth/staff";
import { Authenticator } from "./Authenticator";

export default async function StaffPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { user } = await identity();
  if (!isAdminUser(user)) redirect("/login?next=/admin");
  const enrolled = user?.factors?.find(factor => factor.factor_type === "totp" && factor.status === "verified");
  return <Authenticator factorId={enrolled?.id ?? ""} next={staffDestination((await searchParams).next ?? null)} />;
}
