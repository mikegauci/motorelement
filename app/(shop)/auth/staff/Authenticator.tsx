"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { SignOutButton } from "@/components/shop/orders/SignOutButton";

export function Authenticator({ next, factorId }: { next: string; factorId: string }) {
  const [factor, setFactor] = useState(factorId);
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(form: FormData) {
    const code = String(form.get("code"));
    setBusy(true);
    setError("");
    try {
      if (!factor) {
        const { data, error } = await supabase.auth.mfa.listFactors();
        if (error) throw error;
        if (data.totp.length) return setFactor(data.totp[0].id);
        for (const old of data.all.filter(f => f.factor_type === "totp" && f.status === "unverified")) {
          await supabase.auth.mfa.unenroll({ factorId: old.id });
        }
        const enrolled = await supabase.auth.mfa.enroll({ factorType: "totp", issuer: "Motor Element" });
        if (enrolled.error) throw enrolled.error;
        setSecret(enrolled.data.totp.secret);
        setFactor(enrolled.data.id);
        return;
      }
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor, code });
      if (error) throw error;
      setSecret("");
      const result = await fetch("/api/admin/session", { method: "POST", body: "verify" });
      if (!result.ok) {
        setError("Session unavailable. Sign out and try again, or contact the site owner.");
        return;
      }
      window.location.replace(next);
    } catch {
      setError("Verification failed. Check your authenticator and try again.");
    } finally { setBusy(false); }
  }

  return <div className="mx-auto max-w-md space-y-6 px-6 py-24">
    <h1 className="font-heading text-4xl">Staff verification</h1>
    <form action={submit} className="space-y-5">
      {secret && <div className="ph-no-capture space-y-3">
        <p>Add a time-based account in your authenticator app with this setup key. Keep it private.</p>
        <code className="block break-all rounded bg-white/10 p-3">{secret}</code>
      </div>}
      {factor && <label className="block">Six-digit code
        <input required name="code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" autoFocus
          onChange={e => {
            const digits = e.target.value.replace(/\D/g, "").slice(0, 6);
            e.target.value = digits;
            if (digits.length === 6 && !busy) e.target.form?.requestSubmit();
          }} className="mt-2 block w-full rounded bg-white/10 p-3" />
      </label>}
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} className="w-full rounded bg-ignition p-3 font-bold">{busy ? "Checking…" : factor ? "Verify" : "Set up authenticator"}</button>
    </form>
    <SignOutButton />
  </div>;
}
