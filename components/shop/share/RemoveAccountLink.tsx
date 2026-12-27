"use client";

import { useRouter } from "next/navigation";
import { RemoveOwnLink } from "./RemoveOwnLink";

export function RemoveAccountLink({ token }: { token: string }) {
  const router = useRouter();
  return <RemoveOwnLink link={{ token }} onRemoved={() => router.refresh()} />;
}
