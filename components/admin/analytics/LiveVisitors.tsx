"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { AnalyticsResult, LiveVisitors as LiveData } from "@/lib/analytics/visitors";
import { labelClass } from "@/components/admin/ui/classes";
import { BarList } from "./BarList";
import { AnalyticsNotice } from "./AnalyticsNotice";

const REFRESH_MS = 30_000;

function secondsAgo(iso: string, now: number) {
  const seen = Date.parse(iso.endsWith("Z") || iso.includes("+") ? iso : `${iso}Z`);
  if (!Number.isFinite(seen)) return "";
  const seconds = Math.max(0, Math.round((now - seen) / 1000));
  return seconds < 60 ? `${seconds}s ago` : `${Math.round(seconds / 60)}m ago`;
}

function Pulse() {
  return (
    <span className="relative flex h-2.5 w-2.5" aria-hidden>
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
      <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
    </span>
  );
}

export function LiveVisitors({ variant }: { variant: "card" | "full" }) {
  const [result, setResult] = useState<AnalyticsResult<LiveData> | null>(null);
  const [updatedAt, setUpdatedAt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/admin/analytics/live", {
          cache: "no-store",
          signal: controller.signal,
        });
        const body = (await response.json()) as AnalyticsResult<LiveData>;
        if (controller.signal.aborted) return;
        setResult(response.ok ? body : { status: "error", message: `Request failed (${response.status})` });
      } catch {
        if (controller.signal.aborted) return;
        setResult({ status: "error", message: "Network error." });
      }
      setUpdatedAt(Date.now());
    }
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, REFRESH_MS);
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  if (!result) return <p className="font-body text-sm text-muted">Loading live visitors…</p>;
  if (result.status !== "ok") return <AnalyticsNotice result={result} />;

  const live = result.data;
  const header = (
    <div className="flex items-center gap-3">
      <Pulse />
      <p className="me-stat font-heading text-white" aria-live="polite">{live.total}</p>
      <p className="font-body text-sm text-muted">
        {live.total === 1 ? "visitor" : "visitors"} in the last 5 minutes
      </p>
    </div>
  );

  if (variant === "card") {
    return (
      <div className="flex flex-col gap-4">
        {header}
        <div>
          <p className={`mb-2 ${labelClass}`}>On these pages now</p>
          <BarList rows={live.pages.slice(0, 5)} empty="Nobody on the site right now." />
        </div>
        <Link
          href="/admin/analytics"
          className="font-sub text-xs font-bold uppercase tracking-widest text-muted hover:text-white"
        >
          Full analytics →
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {header}
        <p className="font-body text-xs text-muted">Refreshes every 30 seconds</p>
      </div>
      <div className="grid gap-5 lg:grid-cols-3 [&>*]:min-w-0">
        <div>
          <p className={`mb-2 ${labelClass}`}>Pages</p>
          <BarList rows={live.pages} empty="Nobody on the site right now." />
        </div>
        <div>
          <p className={`mb-2 ${labelClass}`}>Countries</p>
          <BarList rows={live.countries} empty="—" />
        </div>
        <div>
          <p className={`mb-2 ${labelClass}`}>Devices</p>
          <BarList rows={live.devices} empty="—" />
        </div>
      </div>
      {live.recent.length > 0 && (
        <div className="-mx-4 overflow-x-auto sm:mx-0">
          <table className="w-full min-w-[420px] text-left font-body text-sm">
            <thead>
              <tr className="border-b border-border">
                {["Page", "Country", "Device", "Last seen"].map((label) => (
                  <th key={label} scope="col" className={`px-4 pb-2 sm:px-0 sm:pr-4 ${labelClass}`}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {live.recent.map((visitor, index) => (
                <tr key={`${visitor.seenAt}-${index}`} className="border-b border-border/50 text-white">
                  <td className="max-w-[16rem] truncate px-4 py-2 font-mono sm:px-0 sm:pr-4">{visitor.path}</td>
                  <td className="px-4 py-2 sm:px-0 sm:pr-4">{visitor.country}</td>
                  <td className="px-4 py-2 sm:px-0 sm:pr-4">{visitor.device}</td>
                  <td className="px-4 py-2 text-muted sm:px-0 sm:pr-4">{secondsAgo(visitor.seenAt, updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
