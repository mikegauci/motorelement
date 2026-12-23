export const HELP_REPLY_TIME = "We usually reply within 24 hours.";

export const HELP_TOPICS = {
  photo: "Photo",
  artwork: "Artwork",
  sizing: "Sizing",
  delivery: "Delivery and returns",
} as const;

export type HelpTopic = keyof typeof HELP_TOPICS;

const OPEN_EVENT = "me:product-help";

export function isHelpTopic(value: unknown): value is HelpTopic {
  return typeof value === "string" && Object.hasOwn(HELP_TOPICS, value);
}

export function openProductHelp(topic?: HelpTopic) {
  window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: topic }));
}

export function onProductHelpOpen(listener: (topic: HelpTopic | null) => void) {
  function handle(event: Event) {
    const topic = (event as CustomEvent<unknown>).detail;
    listener(isHelpTopic(topic) ? topic : null);
  }
  window.addEventListener(OPEN_EVENT, handle);
  return () => window.removeEventListener(OPEN_EVENT, handle);
}
