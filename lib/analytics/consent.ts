export type ConsentChoice = "accepted" | "rejected";

const CONSENT_COOKIE = "me_consent";
const CONSENT_MAX_AGE_SEC = 60 * 60 * 24 * 180;
export const CONSENT_CHANGE_EVENT = "me:consent-change";

export function readConsent(): ConsentChoice | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie
    .split("; ")
    .find((part) => part.startsWith(`${CONSENT_COOKIE}=`));
  const value = match?.split("=")[1];
  return value === "accepted" || value === "rejected" ? value : null;
}

export function writeConsent(choice: ConsentChoice) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${CONSENT_COOKIE}=${choice}; Max-Age=${CONSENT_MAX_AGE_SEC}; Path=/; SameSite=Lax${secure}`;
  window.dispatchEvent(new CustomEvent(CONSENT_CHANGE_EVENT, { detail: choice }));
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(CONSENT_CHANGE_EVENT);
  channel.postMessage(choice);
  channel.close();
}

export function onConsentFromOtherTab(listener: () => void): () => void {
  if (typeof BroadcastChannel === "undefined") return () => {};
  const channel = new BroadcastChannel(CONSENT_CHANGE_EVENT);
  channel.onmessage = listener;
  return () => channel.close();
}

export function acceptUnlessChosen() {
  if (!readConsent()) writeConsent("accepted");
}

// Always re-read the shared cookie. A background tab may receive old messages late.
export function subscribeConsent(listener: (choice: ConsentChoice | null) => void) {
  let previous = readConsent();
  const sync = () => {
    const current = readConsent();
    if (previous === current) return;
    previous = current;
    listener(current);
  };
  const disconnect = onConsentFromOtherTab(sync);
  window.addEventListener(CONSENT_CHANGE_EVENT, sync);
  window.addEventListener("pageshow", sync);
  document.addEventListener("visibilitychange", sync);
  return () => {
    disconnect();
    window.removeEventListener(CONSENT_CHANGE_EVENT, sync);
    window.removeEventListener("pageshow", sync);
    document.removeEventListener("visibilitychange", sync);
  };
}
