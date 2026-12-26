"use client";

import { useEffect, useState } from "react";
import type { SavedCodeState } from "@/lib/conversion/savedCode";

interface SavedCode {
  saved: SavedCodeState | null;
  creatorCodes: boolean;
}

const EMPTY: SavedCode = { saved: null, creatorCodes: false };
const listeners = new Set<(state: SavedCode) => void>();
let pending: Promise<SavedCode> | null = null;

function loadSavedCode() {
  pending ??= fetch("/api/saved-code", { cache: "no-store" })
    .then((response) => (response.ok ? response.json() : EMPTY))
    .then((result: Partial<SavedCode>) => ({ ...EMPTY, ...result }))
    .catch(() => EMPTY);
  return pending;
}

export function forgetSavedCode() {
  pending = Promise.resolve(EMPTY);
  return fetch("/api/saved-code", { method: "DELETE" }).catch(() => undefined);
}

export async function enterCreatorCode(code: string): Promise<string | null> {
  try {
    const response = await fetch("/api/saved-code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    const result = (await response.json()) as SavedCode & { error?: string };
    if (!response.ok) return result.error ?? "Something went wrong. Please try again.";
    pending = Promise.resolve(result);
    listeners.forEach((listener) => listener(result));
    return null;
  } catch {
    return "Something went wrong. Check your connection and try again.";
  }
}

export function useSavedCodeState() {
  const [state, setState] = useState(EMPTY);

  useEffect(() => {
    let live = true;
    listeners.add(setState);
    loadSavedCode().then((result) => {
      if (live) setState(result);
    });
    return () => {
      live = false;
      listeners.delete(setState);
    };
  }, []);

  return state;
}

export function useSavedCode() {
  return useSavedCodeState().saved;
}
