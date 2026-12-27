"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Download, Link2, Loader2, Share, X } from "lucide-react";
import { REFERRAL_CREDIT, REFERRAL_MINIMUM, REFERRAL_PERCENT_OFF } from "@/lib/referrals/terms";
import { formatDownloadArtworkPrice } from "@/lib/shop/downloadArtwork";
import { findOwnLink, forgetOwnLink, saveOwnLink, type OwnLink } from "@/lib/sharedDesigns/ownLinks";
import {
  isSharedTheme,
  SHARE_BACKGROUNDS,
  SHARE_THEME_HEADER,
  SHARE_THEMES,
  SHARED_DESIGN_KEY_HEADER,
  sharedDesignPath,
  sharedPicturePath,
  type OrderShareAccess,
  type SharedTheme,
} from "@/lib/sharedDesigns/path";
import { trackSharedDesign } from "@/lib/sharedDesigns/track";
import { fingerprint, reducedArtwork } from "./artworkFile";
import { RemoveOwnLink } from "./RemoveOwnLink";

const PICTURE_NAME = "motor-element-artwork.jpg";
const SHARE_TITLE = "My car, drawn by Motor Element";

const actionClass =
  "flex min-h-[52px] w-full items-center justify-center gap-2.5 px-2 font-sub font-bold uppercase tracking-widest text-white transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50";
const mainClass = `${actionClass} bg-ignition text-base hover:bg-ignition/90`;
const plainClass = `${actionClass} border border-border bg-carbon text-sm hover:bg-white/10`;

const subscribe = () => () => undefined;
const canUseShareSheet = () => typeof navigator.share === "function";
const savesThroughShareSheet = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

type NewDesign = { productSlug: string; artwork: string };
type OrderedDesign = { itemId: string; access: OrderShareAccess };
type Design = NewDesign | OrderedDesign;
type Picture = { file: File; theme: SharedTheme | null };
type Ready = {
  link: { token: string; key?: string };
  offer: boolean;
  url: string;
  picture: Picture;
  pictureUrl: string;
  recolor: (theme: SharedTheme) => Promise<void>;
};
type State = { status: "loading" } | { status: "failed"; error: string } | { status: "removed" } | ({ status: "ready" } & Ready);

async function fetchPicture(token: string): Promise<Picture | null> {
  const response = await fetch(sharedPicturePath(token), { cache: "no-store" });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("We couldn't load your picture. Please try again.");
  const theme = response.headers.get(SHARE_THEME_HEADER);
  return {
    file: new File([await response.blob()], PICTURE_NAME, { type: "image/jpeg" }),
    theme: isSharedTheme(theme) ? theme : null,
  };
}

const COLOR_ERROR = "We couldn't change the color. Please try again.";

async function failure(response: Response, fallback: string) {
  const data = await response.json().catch(() => ({}));
  return typeof data.error === "string" ? data.error : fallback;
}

async function createLink(file: Blob, productSlug: string, artwork: string): Promise<OwnLink> {
  const response = await fetch(`/api/shared-designs?product=${encodeURIComponent(productSlug)}`, {
    method: "POST",
    headers: { "Content-Type": "image/png" },
    body: file,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.token) throw new Error(data.error || "We couldn't make your link. Please try again.");
  const link = { token: data.token, key: data.key, artwork };
  saveOwnLink(link);
  return link;
}

async function linkForNewDesign({ artwork: source, productSlug }: NewDesign) {
  const file = await reducedArtwork(source);
  const artwork = await fingerprint(file, productSlug);
  let link = findOwnLink({ artwork });
  let picture = link && (await fetchPicture(link.token));
  if (link && !picture) forgetOwnLink(link.token);
  if (!link || !picture) {
    link = await createLink(file, productSlug, artwork);
    picture = await fetchPicture(link.token);
    if (!picture) throw new Error("We couldn't load your picture. Please try again.");
  }
  const { token, key } = link;
  const recolor = async (theme: SharedTheme) => {
    const response = await fetch(`/api/shared-designs/${token}?theme=${theme}`, {
      method: "PUT",
      headers: { "Content-Type": "image/png", [SHARED_DESIGN_KEY_HEADER]: key },
      body: file,
    });
    if (!response.ok) throw new Error(await failure(response, COLOR_ERROR));
  };
  return { link, picture, offer: false, recolor };
}

async function requestOrderLink({ itemId, access }: OrderedDesign, theme?: SharedTheme) {
  const response = await fetch("/api/shared-designs/order", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ itemId, access, theme }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.token) throw new Error(data.error || "We couldn't make your link. Please try again.");
  return data as { token: string; key: string | null; offer: boolean };
}

async function linkForOrder(design: OrderedDesign) {
  const { itemId } = design;
  const { token, key, offer } = await requestOrderLink(design);
  if (key) saveOwnLink({ token, key, artwork: `order:${itemId}` });
  const recolor = async (theme: SharedTheme) => {
    await requestOrderLink(design, theme);
  };
  const picture = await fetchPicture(token);
  if (!picture) throw new Error("We couldn't load your picture. Please try again.");
  return { link: { token, key: key ?? findOwnLink({ token })?.key }, picture, offer, recolor };
}

async function prepare(design: Design): Promise<Ready> {
  const { link, picture, offer, recolor } = await ("itemId" in design ? linkForOrder(design) : linkForNewDesign(design));
  return {
    link,
    offer,
    picture,
    recolor,
    pictureUrl: URL.createObjectURL(picture.file),
    url: `${window.location.origin}${sharedDesignPath(link.token)}`,
  };
}

const preparing = new Map<string, Promise<Ready>>();

const designId = (design: Design) => ("itemId" in design ? design.itemId : `${design.productSlug}:${design.artwork}`);

function prepareOnce(design: Design) {
  const id = designId(design);
  const running = preparing.get(id) ?? prepare(design).finally(() => preparing.delete(id));
  preparing.set(id, running);
  return running;
}

export function ShareWindow({
  design,
  download,
  onClose,
}: {
  design: Design;
  download?: { added: boolean; onAdd: () => void };
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<State>({ status: "loading" });
  const [message, setMessage] = useState<string | null>(null);
  const [coloring, setColoring] = useState<SharedTheme | null>(null);
  const [addedHere, setAddedHere] = useState(false);
  const canShare = useSyncExternalStore(subscribe, canUseShareSheet, () => false);
  const ready = state.status === "ready" ? state : null;
  const usable = ready && !coloring ? ready : null;
  const id = designId(design);
  const latestDesign = useRef(design);
  const removable = !!ready?.link.key || ("access" in design && design.access.via === "account");

  const load = useCallback(() => {
    let current = true;
    prepareOnce(latestDesign.current).then(
      (result) => current && setState({ status: "ready", ...result }),
      (error: unknown) =>
        current &&
        setState({
          status: "failed",
          error: error instanceof Error && error.message ? error.message : "We couldn't make your picture. Please try again.",
        })
    );
    return () => {
      current = false;
    };
  }, []);

  useEffect(() => {
    latestDesign.current = design;
  });
  useEffect(() => load(), [load, id]);

  function retry() {
    setState({ status: "loading" });
    load();
  }

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    const { style } = document.documentElement;
    const previous = style.overflow;
    style.overflow = "hidden";
    return () => {
      style.overflow = previous;
    };
  }, []);

  const pictureUrl = ready?.pictureUrl;
  useEffect(() => () => void (pictureUrl && URL.revokeObjectURL(pictureUrl)), [pictureUrl]);

  async function share({ link, url }: Ready) {
    setMessage(null);
    try {
      await navigator.share({ title: SHARE_TITLE, url });
      trackSharedDesign(link.token, "share");
    } catch (error) {
      if ((error as Error).name !== "AbortError") setMessage("Couldn't open sharing. Copy the link instead.");
    }
  }

  async function copy({ link, url }: Ready) {
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Link copied");
      trackSharedDesign(link.token, "share");
    } catch {
      setMessage(`Couldn't copy. Here is your link: ${url}`);
    }
  }

  async function changeColor(theme: SharedTheme, current: Ready) {
    setMessage(null);
    setColoring(theme);
    try {
      await current.recolor(theme);
      const picture = await fetchPicture(current.link.token);
      if (!picture) throw new Error(COLOR_ERROR);
      const next = { ...current, picture, pictureUrl: URL.createObjectURL(picture.file) };
      setState({ status: "ready", ...next });
    } catch (error) {
      setMessage(error instanceof Error && error.message ? error.message : COLOR_ERROR);
    } finally {
      setColoring(null);
    }
  }

  async function save({ picture: { file }, pictureUrl: href }: Ready) {
    if (savesThroughShareSheet() && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] }).catch(() => undefined);
      return;
    }
    const anchor = document.createElement("a");
    anchor.href = href;
    anchor.download = PICTURE_NAME;
    anchor.click();
    setMessage("Picture saved");
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="share-artwork-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      className="mx-0 mb-0 mt-auto max-h-[100dvh] w-full max-w-none overflow-y-auto overscroll-contain border-t border-border bg-obsidian p-0 font-body text-white backdrop:bg-void/80 sm:m-auto sm:max-w-[440px] sm:border"
    >
      <div className="px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-5">
        <div className="flex items-center justify-between gap-4">
          <h2 id="share-artwork-title" className="font-heading text-[32px] uppercase leading-none">
            Share your artwork
          </h2>
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Close" className="-mr-2 p-2 text-white hover:text-muted">
            <X size={22} aria-hidden />
          </button>
        </div>

        {state.status === "removed" ? (
          <div role="status" className="py-8">
            <p className="text-base">Your link is removed. The page and its picture are gone.</p>
            <p className="mt-2 text-sm text-muted">
              Pictures people already saved, or that still show in a chat, can&apos;t be taken back.
            </p>
            <button type="button" onClick={retry} className={`${plainClass} mt-6`}>
              Make a new link
            </button>
          </div>
        ) : (
          <>
            <div className="mx-auto relative mt-4 flex aspect-[4/5] h-[min(340px,40dvh)] items-center justify-center bg-carbon">
              {state.status === "loading" && (
                <p role="status" className="flex flex-col items-center gap-3 text-sm text-muted">
                  <Loader2 className="motion-safe:animate-spin" size={24} aria-hidden />
                  Making your picture…
                </p>
              )}
              {state.status === "failed" && (
                <div role="alert" className="px-5 text-center text-sm">
                  <p>{state.error}</p>
                  <button type="button" onClick={retry} className="mt-3 underline underline-offset-4">
                    Try again
                  </button>
                </div>
              )}
              {ready && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={ready.pictureUrl} alt="Your artwork, ready to share" className="h-full w-full object-contain" />
              )}
              {coloring && (
                <div role="status" className="absolute inset-0 flex items-center justify-center bg-void/60">
                  <Loader2 className="motion-safe:animate-spin" size={24} aria-hidden />
                  <span className="sr-only">Changing the color…</span>
                </div>
              )}
            </div>

            <div role="group" aria-label="Background color" className="mt-3 flex justify-center gap-1">
              {SHARE_THEMES.map((theme) => {
                const { label, color } = SHARE_BACKGROUNDS[theme];
                const selected = (coloring ?? ready?.picture.theme) === theme;
                return (
                  <button
                    key={theme}
                    type="button"
                    aria-label={label}
                    title={label}
                    aria-pressed={selected}
                    disabled={!usable}
                    onClick={() => usable && !selected && changeColor(theme, usable)}
                    className="flex h-11 w-11 items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:cursor-not-allowed"
                  >
                    <span
                      style={{ backgroundColor: color }}
                      className={`h-8 w-8 rounded-full border border-white/40 ${
                        selected ? "ring-2 ring-white ring-offset-2 ring-offset-obsidian" : ""
                      } ${ready ? "" : "opacity-50"}`}
                    />
                  </button>
                );
              })}
            </div>

            {canShare && (
              <button type="button" disabled={!usable} onClick={() => usable && share(usable)} className={`${mainClass} mt-4`}>
                <Share size={18} aria-hidden />
                Share
              </button>
            )}
            <div className={`grid grid-cols-2 gap-3 ${canShare ? "mt-3" : "mt-4"}`}>
              <button
                type="button"
                disabled={!usable}
                onClick={() => usable && copy(usable)}
                className={canShare ? plainClass : `${mainClass} !text-sm`}
              >
                <Link2 size={18} aria-hidden />
                Copy link
              </button>
              <button type="button" disabled={!usable} onClick={() => usable && save(usable)} className={plainClass}>
                <Download size={18} aria-hidden />
                Save picture
              </button>
            </div>

            <p role="status" className={message ? "mt-3 break-words text-sm text-white" : "sr-only"}>
              {message}
            </p>
            <p className="mt-3 text-[13px] leading-normal text-neutral-400">
              Anyone with the link can see your artwork.{" "}
              {ready && !removable && (
                <>
                  To remove it,{" "}
                  <Link href="/account" className="underline underline-offset-4 hover:text-white">
                    sign in to your account
                  </Link>
                  .
                </>
              )}
              {(!ready || removable) && "You can remove it here at any time. "}
              {ready && removable && (
                <RemoveOwnLink
                  link={ready.link}
                  onRemoved={() => {
                    setMessage(null);
                    setState({ status: "removed" });
                  }}
                />
              )}
            </p>
            {ready?.offer && (
              <p className="mt-3 border-t border-border pt-3 text-[13px] leading-normal text-white">
                Friends who use your link get {REFERRAL_PERCENT_OFF}% off their first order. You get {REFERRAL_CREDIT}{" "}
                store credit once it&apos;s delivered, if they spend {REFERRAL_MINIMUM} or more.
              </p>
            )}
            {addedHere ? (
              <p role="status" className="mt-3 border-t border-border pt-3 text-[13px] leading-normal text-white">
                Full-size file added. You&apos;ll get it after checkout.
              </p>
            ) : (
              download && !download.added && (
                <p className="mt-3 border-t border-border pt-3 text-[13px] leading-normal text-neutral-400">
                  Want the full-size file without our logo?{" "}
                  <button
                    type="button"
                    onClick={() => {
                      download.onAdd();
                      setAddedHere(true);
                    }}
                    className="text-white underline underline-offset-4"
                  >
                    Add it to your order for {formatDownloadArtworkPrice()}
                  </button>
                  .
                </p>
              )
            )}
          </>
        )}
      </div>
    </dialog>
  );
}
