"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { Loader2 } from "lucide-react";
import type { ListResult } from "@/lib/admin/list";
import type { CarPhoto } from "@/lib/carLibrary/options";
import { Modal } from "@/components/admin/ui/Modal";
import { buttonClass, inputClass } from "@/components/admin/ui/classes";

const SEARCH_DELAY_MS = 250;

type Results = { photos: CarPhoto[]; total: number; page: number };

async function searchLibrary(q: string, page: number, signal?: AbortSignal): Promise<ListResult<CarPhoto>> {
  const response = await fetch(`/api/admin/car-library?${new URLSearchParams({ q, page: String(page) })}`, { signal });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) throw new Error(body?.error || "Could not load the car library.");
  return body;
}

export function CarLibraryPicker({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (photo: CarPhoto) => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Results | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [watermarked, setWatermarked] = useState<CarPhoto | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const { rows, total } = await searchLibrary(query, 1, controller.signal);
        setResults({ photos: rows, total, page: 1 });
        setError(null);
      } catch (reason) {
        if (!controller.signal.aborted) setError((reason as Error).message);
      }
    }, SEARCH_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (reason) {
      setError((reason as Error).message || "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    if (busy) return;
    setWatermarked(null);
    onClose();
  };

  const choose = (photo: CarPhoto) =>
    run(async () => {
      await onPick(photo);
      setWatermarked(null);
      onClose();
    });

  const loadMore = (current: Results) =>
    run(async () => {
      const page = current.page + 1;
      const { rows, total } = await searchLibrary(query, page);
      const known = new Set(current.photos.map(({ id }) => id));
      setResults({ photos: [...current.photos, ...rows.filter(({ id }) => !known.has(id))], total, page });
    });

  return (
    <Modal open={open} onClose={close} title="Choose from the car library" size="xl">
      {watermarked ? (
        <div role="alert" className="flex flex-col gap-4">
          <p className="text-sm">
            <strong>{watermarked.title}</strong> has a visible photographer credit or logo. It will show wherever you use
            this photo.
          </p>
          {watermarked.thumbUrl && (
            <div className="relative aspect-[4/3] w-full max-w-sm bg-carbon">
              <Image src={watermarked.thumbUrl} alt="" fill sizes="384px" unoptimized className="object-contain" />
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-initial-focus
              disabled={busy}
              onClick={() => setWatermarked(null)}
              className={buttonClass.secondary}
            >
              Choose another
            </button>
            <button type="button" disabled={busy} onClick={() => choose(watermarked)} className={buttonClass.primary}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              Use it anyway
            </button>
          </div>
        </div>
      ) : (
        <>
          <input
            type="search"
            data-initial-focus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search make, model, year or color"
            aria-label="Search the car library"
            className={inputClass}
          />
          <div aria-busy={busy || !results} className="mt-4 max-h-[55vh] overflow-y-auto">
            {!results && !error && <p className="text-sm text-muted">Loading photos…</p>}
            {results?.photos.length === 0 && <p className="text-sm text-muted">No photos match that search.</p>}
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {results?.photos.map((photo) => (
                <li key={photo.id}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => (photo.hasWatermark ? setWatermarked(photo) : choose(photo))}
                    className="block w-full border border-border bg-carbon text-left transition-colors hover:border-white/50 disabled:opacity-50"
                  >
                    <span className="relative block aspect-[4/3]">
                      {photo.thumbUrl && (
                        <Image src={photo.thumbUrl} alt="" fill sizes="240px" unoptimized className="object-cover" />
                      )}
                    </span>
                    <span className="block p-2 text-xs text-white">
                      {photo.title}
                      {photo.hasWatermark && <span className="mt-1 block text-yellow-400">Has a photographer credit</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {results && results.photos.length < results.total && (
              <button type="button" disabled={busy} onClick={() => loadMore(results)} className={`${buttonClass.secondary} mt-4`}>
                Show more
              </button>
            )}
          </div>
        </>
      )}
      {busy && !watermarked && (
        <p role="status" className="mt-4 flex items-center gap-2 text-sm text-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Working…
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm text-redline">
          {error}
        </p>
      )}
    </Modal>
  );
}
