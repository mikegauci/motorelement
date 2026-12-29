"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { supabase } from "@/lib/supabase/client";
import { IDLE_MS } from "@/lib/auth/staff";

export function SessionClock() {
  useEffect(() => {
    let last = Date.now();
    let touched = 0;
    let closing = false;
    async function exit() {
      if (closing) return;
      closing = true;
      try { await supabase.auth.signOut({ scope: "local" }); }
      finally { window.location.replace("/login?next=" + encodeURIComponent(window.location.pathname)); }
    }
    const channel = new BroadcastChannel("staff-activity");
    channel.onmessage = () => { last = touched = Date.now(); };
    async function touch() {
      if (closing || document.hidden) return;
      if (Date.now() - last >= IDLE_MS) return exit();
      last = Date.now();
      if (last - touched < 60_000) return;
      touched = last;
      try {
        const res = await fetch("/api/admin/session", { method: "POST", body: "touch" });
        if (res.status === 403) return exit();
        if (res.ok) channel.postMessage("active");
      } catch { /* The server enforces the deadline independently. */ }
    }
    void touch();
    const timer = setInterval(() => { if (Date.now() - last >= IDLE_MS) void exit(); }, 5000);
    const events = ["pointerdown", "keydown", "scroll"];
    events.forEach(event => window.addEventListener(event, touch, true));
    return () => {
      clearInterval(timer);
      channel.close();
      events.forEach(event => window.removeEventListener(event, touch, true));
    };
  }, []);
  return null;
}

export function RevokeOthers() {
  const router = useRouter();
  return <button className="rounded border border-white/30 px-3 py-2" onClick={async () => {
    const res = await fetch("/api/admin/session", { method: "POST", body: "revoke" });
    if (res.ok) window.location.reload();
    else router.replace("/auth/staff?next=/admin/security");
  }}>Revoke other sessions</button>;
}
