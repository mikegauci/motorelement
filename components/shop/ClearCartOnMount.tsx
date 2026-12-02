"use client";

import { useEffect } from "react";
import { useCart } from "@/hooks/useCart";

export function ClearCartOnMount() {
  const { items, clear } = useCart();

  useEffect(() => {
    if (items.length > 0) clear();
  }, [items.length, clear]);

  return null;
}
