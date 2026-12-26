"use client";

import { useState } from "react";
import { Share } from "lucide-react";
import type { OrderShareAccess } from "@/lib/sharedDesigns/path";
import { ShareWindow } from "./ShareWindow";

export function ShareOrderItem({
  itemId,
  itemName,
  access,
}: {
  itemId: string;
  itemName: string;
  access: OrderShareAccess;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Share my artwork: ${itemName}`}
        className="inline-flex items-center gap-2 border border-border px-3 py-2 font-sub text-xs font-bold uppercase tracking-widest text-white hover:border-ignition"
      >
        <Share size={14} aria-hidden />
        Share my artwork
      </button>
      {open && <ShareWindow design={{ itemId, access }} onClose={() => setOpen(false)} />}
    </>
  );
}
