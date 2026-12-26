"use client";

import { useEffect, useSyncExternalStore, type ComponentProps } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { rememberShared } from "@/lib/analytics/sharedSource";
import { findOwnLink } from "@/lib/sharedDesigns/ownLinks";
import { trackSharedDesign } from "@/lib/sharedDesigns/track";
import { RemoveOwnLink } from "./RemoveOwnLink";

const subscribe = () => () => undefined;

export function MakeYoursLink({ token, ...link }: ComponentProps<typeof Link> & { token: string }) {
  return (
    <Link
      {...link}
      onClick={() => {
        if (findOwnLink({ token })) return;
        rememberShared(token);
        trackSharedDesign(token, "make_yours");
      }}
    />
  );
}

export function SharedDesignOwner({ token }: { token: string }) {
  const router = useRouter();
  const key = useSyncExternalStore(subscribe, () => findOwnLink({ token })?.key ?? null, () => null);

  useEffect(() => trackSharedDesign(token, "visit"), [token]);

  if (key) {
    return (
      <>
        You shared this artwork.{" "}
        <RemoveOwnLink
          link={{ token, key }}
          onRemoved={() => {
            window.scrollTo(0, 0);
            router.refresh();
          }}
        />
      </>
    );
  }
  return (
    <>
      Is this your artwork?{" "}
      <Link href={`/contact#artwork=${token}`} className="underline underline-offset-4 hover:text-white">
        Ask us to remove it
      </Link>
    </>
  );
}
