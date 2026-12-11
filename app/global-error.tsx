"use client";

import { useEffect } from "react";
import { captureClientError } from "@/lib/observability/client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    captureClientError(error, { boundary: "global", digest: error.digest ?? null });
  }, [error]);

  return (
    <html lang="en">
      <body style={{ background: "#0a0a0a", color: "#fff", fontFamily: "system-ui, sans-serif" }}>
        <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", textAlign: "center", padding: 24 }}>
          <div>
            <h1 style={{ fontSize: 40, margin: 0 }}>ENGINE STALLED</h1>
            <p style={{ color: "#a3a3a3", marginTop: 16 }}>
              Something went wrong. Try again, and if it keeps happening, let us know.
            </p>
            {error.digest && <p style={{ color: "#737373", fontSize: 12 }}>Ref: {error.digest}</p>}
            <button
              type="button"
              onClick={reset}
              style={{ marginTop: 24, padding: "12px 24px", background: "#DC2626", color: "#fff", border: 0, cursor: "pointer" }}
            >
              TRY AGAIN
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
