"use client";

import { useState } from "react";
import { CodeForm } from "@/components/shop/giftCards/CartGiftCards";
import { enterCreatorCode } from "@/hooks/useSavedCode";

export function CreatorCodeEntry({ className = "" }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={className}>
      {open ? (
        <CodeForm
          id="creator-code"
          label="Creator code"
          action="Apply"
          maxLength={15}
          className="font-mono uppercase"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          onSubmit={enterCreatorCode}
        />
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="font-body text-sm text-white underline underline-offset-4 transition-colors hover:text-ignition"
        >
          Have a creator&apos;s code?
        </button>
      )}
    </div>
  );
}
