"use client";

import { useEffect, useState } from "react";
import { Share } from "lucide-react";
import { ShareWindow } from "./ShareWindow";

export function ShareArtwork({
  productSlug,
  artwork,
  photo,
  downloadAdded,
  onAddDownload,
}: {
  productSlug: string;
  artwork: string | null;
  photo: string | null;
  downloadAdded: boolean;
  onAddDownload: () => void;
}) {
  const [available, setAvailable] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const request = new AbortController();
    fetch("/api/shared-designs", { signal: request.signal })
      .then((response) => response.json())
      .then((data: { available?: boolean }) => setAvailable(data.available === true))
      .catch(() => undefined);
    return () => request.abort();
  }, []);

  if (!available || !artwork) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 flex w-full items-center justify-center gap-2 border border-border bg-carbon px-4 py-3 font-sub text-xs font-bold uppercase tracking-widest text-white transition hover:border-white/30 hover:bg-white/10"
      >
        <Share size={14} aria-hidden />
        Share your artwork
      </button>
      {open && (
        <ShareWindow
          design={{ productSlug, artwork }}
          photo={photo}
          download={{ added: downloadAdded, onAdd: onAddDownload }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
