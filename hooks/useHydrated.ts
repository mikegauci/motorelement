"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const client = () => true;
const server = () => false;

// Keep the hydration render identical to the server snapshot.
export function useHydrated() {
  return useSyncExternalStore(subscribe, client, server);
}
