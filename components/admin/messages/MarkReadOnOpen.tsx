"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { markContactMessageReadAction } from "@/app/(admin)/admin/messages/actions";

export function MarkReadOnOpen({ id }: { id: string }) {
  const router = useRouter();
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    markContactMessageReadAction({ id })
      .then((result) => {
        if (result.ok && result.data) router.refresh();
      })
      .catch(() => undefined);
  }, [id, router]);

  return null;
}
