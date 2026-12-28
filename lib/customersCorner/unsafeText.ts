const LINK = /https?:|www\.|\b[a-z0-9-]+\.(com|net|org|io|co|shop|store|xyz|info|biz|me|app|link|uk|de|fr|it|ru)\b/i;
const EMAIL = /\S@\S+\.\S/;
const PHONE = /(?:\d[\s().-]*){7,}/;
const SWEARS = [
  "fuck", "shit", "cunt", "bitch", "nigger", "nigga", "faggot", "whore", "slut", "twat", "asshole", "arsehole", "bastard", "retard",
];
const WHOLE_SWEARS = ["wank", "wanker", "dick", "cock", "pussy", "fag", "ass", "arse", "rape", "nazi", "hitler", "kkk", "porn", "sex", "tits", "piss", "cum"];
const LOOKALIKES: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", $: "s", "!": "i" };

function swears(text: string) {
  const plain = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const words = plain.split(/[^a-z0-9@$!]+/).filter(Boolean);
  const read = words.map((word) => word.replace(/[013457@$!]/g, (character) => LOOKALIKES[character]));
  return (
    read.some((word) => SWEARS.some((swear) => word.includes(swear))) ||
    [...words, ...plain.split(/[^a-z]+/)].some((word) => WHOLE_SWEARS.includes(word))
  );
}

export function unsafeListingText(details: { model: string; first_name: string; instagram: string | null }): string | null {
  const shown = [details.model, details.first_name];
  if (shown.some((text) => LINK.test(text) || EMAIL.test(text))) return "The car or name looks like it has a link or email address";
  if (shown.some((text) => PHONE.test(text))) return "The car or name looks like it has a phone number";
  if ([...shown, details.instagram ?? ""].some(swears)) return "The car, name or Instagram handle may have a swear word";
  return null;
}
