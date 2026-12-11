"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { Button } from "@/components/ui/Button";

const LINK_MESSAGES: Record<string, string> = {
  expired: "That sign-in link has expired or was already used. Request a new one below.",
  invalid: "That sign-in link is invalid. Request a new one below.",
  staff: "Staff accounts sign in with a password.",
};

const inputClass =
  "w-full bg-carbon border border-border rounded-none p-3 text-white font-body text-sm placeholder:text-muted focus:outline-none focus:border-ignition";
const labelClass =
  "block font-sub font-bold uppercase tracking-widest text-label text-muted mb-2";

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const searchParams = useSearchParams();
  const linkMessage = LINK_MESSAGES[searchParams.get("link") ?? ""] ?? null;
  const [staffMode, setStaffMode] = useState(searchParams.get("link") === "staff");

  return (
    <div className="flex min-h-screen items-center justify-center bg-void px-4">
      <div className="w-full max-w-md bg-obsidian border border-border p-8">
        <h1 className="text-center font-heading text-4xl text-white mb-2">
          MOTOR ELEMENT
        </h1>
        <p className="mb-8 text-center font-sub text-xs font-bold uppercase tracking-widest text-muted">
          {staffMode ? "Staff sign-in" : "My account"}
        </p>

        {linkMessage && (
          <p role="alert" className="mb-6 text-redline font-body text-sm">
            {linkMessage}
          </p>
        )}

        {staffMode ? <PasswordForm /> : <MagicLinkForm />}

        <div className="mt-8 space-y-3 text-center text-sm text-muted">
          {!staffMode && (
            <p>
              Just want to check one order?{" "}
              <Link href="/track-order" className="text-white underline hover:text-ignition">
                Track it without signing in
              </Link>
            </p>
          )}
          <button
            type="button"
            onClick={() => setStaffMode((value) => !value)}
            className="text-xs uppercase tracking-widest text-muted transition-colors hover:text-white"
          >
            {staffMode ? "Customer sign-in" : "Staff sign-in"}
          </button>
        </div>
      </div>
    </div>
  );
}

function MagicLinkForm() {
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/magic-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, next: searchParams.get("next") ?? "/account" }),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
      if (!res.ok) {
        setError(data.error || "We couldn't send a sign-in link. Please try again.");
      } else {
        setSent(data.message || "Check your inbox for a sign-in link.");
      }
    } catch {
      setError("We couldn't send a sign-in link. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <div role="status" className="text-center">
        <p className="font-body text-sm text-white">{sent}</p>
        <p className="mt-4 font-body text-xs text-muted">
          Use the email address you ordered with. Nothing there? Check spam, or{" "}
          <button
            type="button"
            onClick={() => setSent(null)}
            className="underline hover:text-white"
          >
            try another address
          </button>
          .
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <p className="font-body text-sm text-muted">
        Enter the email you ordered with and we&apos;ll send you a one-time sign-in link. No
        password needed.
      </p>
      <div>
        <label htmlFor="email" className={labelClass}>
          Email
        </label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          required
          className={inputClass}
        />
      </div>

      {error && <p className="text-redline font-body text-sm">{error}</p>}

      <Button type="submit" variant="primary" size="lg" disabled={loading} className="w-full">
        {loading ? "SENDING..." : "EMAIL ME A SIGN-IN LINK"}
      </Button>
    </form>
  );
}

function PasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const { error: authError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (authError) {
      setError(authError.message);
      setLoading(false);
      return;
    }

    const next = searchParams.get("next");
    const destination =
      next && next.startsWith("/") && !next.startsWith("//") ? next : "/account";
    router.push(destination);
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="staff-email" className={labelClass}>
          Email
        </label>
        <input
          id="staff-email"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          required
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="password" className={labelClass}>
          Password
        </label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Your password"
          required
          className={inputClass}
        />
      </div>

      {error && <p className="text-redline font-body text-sm">{error}</p>}

      <Button type="submit" variant="primary" size="lg" disabled={loading} className="w-full">
        {loading ? "SIGNING IN..." : "SIGN IN"}
      </Button>
    </form>
  );
}
