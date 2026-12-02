"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const INTERVAL_MS = 3000;
const MAX_ATTEMPTS = 20;

export function RefreshWhilePending() {
  const router = useRouter();
  const [attempts, setAttempts] = useState(0);

  useEffect(() => {
    if (attempts >= MAX_ATTEMPTS) return;
    const timer = setTimeout(() => {
      router.refresh();
      setAttempts((n) => n + 1);
    }, INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [attempts, router]);

  if (attempts < MAX_ATTEMPTS) return null;

  return (
    <p className="mt-4 font-body text-sm text-muted">
      This is taking longer than usual. Refresh the page in a minute, or check
      your email for confirmation.
    </p>
  );
}
