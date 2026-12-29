import { readBodyWithLimit } from "@/lib/api/imageInput";
import { z } from "zod";
import { siteUrl } from "@/lib/email/layout";
import { photoCredit, type PhotoCredit } from "./model";

const API = "https://commons.wikimedia.org/w/api.php";
const PREVIEW_WIDTH = 960;
const FULL_WIDTH = 1920;
const MIN_WIDTH = 1200;
const SEARCH_LIMIT = 12;
const ATTEMPTS = 4;
const MAX_PARALLEL = 3;
const RETRY_WAIT_MS = 3000;
const TIMEOUT_MS = 20000;
const MAX_BYTES = 25_000_000;
const FREE_LICENSE = /^(cc0|pd|cc-by(-sa)?-\d\.\d)/i;

const field = z.object({ value: z.coerce.string() }).optional();
const page = z.object({
  title: z.string(),
  index: z.number().optional(),
  imageinfo: z
    .array(
      z.object({
        url: z.string(),
        thumburl: z.string().optional(),
        descriptionurl: z.string(),
        width: z.number(),
        height: z.number(),
        mime: z.string(),
        extmetadata: z.object({
          License: field,
          LicenseShortName: field,
          LicenseUrl: field,
          Artist: field,
          Attribution: field,
          Restrictions: field,
          NonFree: field,
          ImageDescription: field,
        }),
      }),
    )
    .min(1),
});

export type CommonsPhoto = {
  preview: string;
  full: string;
  description: string;
  credit: PhotoCredit;
};

const entities: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function plainText(html: string) {
  return html
    .replace(/<(style|script)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
      if (code[0] !== "#") return entities[code.toLowerCase()] ?? whole;
      const point =
        code[1].toLowerCase() === "x"
          ? parseInt(code.slice(2), 16)
          : Number(code.slice(1));
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : "";
    })
    .replace(/\s+/g, " ")
    .trim();
}

let active = 0;
const queue: (() => void)[] = [];

async function wikimedia(url: string): Promise<{ ok: boolean; status: number; data: Buffer }> {
  if (active >= MAX_PARALLEL)
    await new Promise<void>((resolve) => queue.push(resolve));
  else active++;
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": `MotorElement/1.0 (${siteUrl()}/contact)` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "error",
    });
    const data = await readBodyWithLimit(response, MAX_BYTES);
    if (!data) throw new Error("Photo is too large");
    return { ok: response.ok, status: response.status, data };
  } finally {
    const next = queue.shift();
    if (next) next();
    else active--;
  }
}

const trusted = (url: string) =>
  /^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(url);

export function readPhoto(input: unknown): CommonsPhoto | null {
  const parsed = page.safeParse(input);
  if (!parsed.success) return null;
  const info = parsed.data.imageinfo[0];
  const meta = info.extmetadata;
  const ratio = info.width / info.height;
  const license = meta.License?.value ?? "";
  if (
    !/^image\/(jpeg|png|webp)$/.test(info.mime) ||
    info.width < MIN_WIDTH ||
    ratio < 1.2 ||
    ratio > 2.4 ||
    !FREE_LICENSE.test(license) ||
    /-(nc|nd)\b/i.test(license) ||
    meta.NonFree?.value === "true" ||
    meta.Restrictions?.value ||
    !info.thumburl ||
    !trusted(info.thumburl) ||
    !trusted(info.url)
  )
    return null;
  const credit = photoCredit.safeParse({
    title: parsed.data.title.replace(/^File:/, "").replace(/\.\w+$/, ""),
    author: plainText(meta.Attribution?.value || meta.Artist?.value || ""),
    license: meta.LicenseShortName?.value ?? "",
    licenseUrl: meta.LicenseUrl?.value.replace(/^http:/, "https:") || null,
    sourceUrl: info.descriptionurl,
  });
  if (!credit.success) return null;
  if (/^cc-by/i.test(license) && !credit.data.licenseUrl) return null;
  return {
    preview: info.thumburl,
    full:
      info.width > FULL_WIDTH
        ? info.thumburl.replace(`/${PREVIEW_WIDTH}px-`, `/${FULL_WIDTH}px-`)
        : info.url,
    description: plainText(meta.ImageDescription?.value ?? "").slice(0, 300),
    credit: credit.data,
  };
}

export function searchTerms(query: string) {
  return query
    .replace(/[^\p{L}\p{N}\s/-]/gu, " ")
    .split(/\s+/)
    .map((word) => word.replace(/^[-/]+|[-/]+$/g, ""))
    .filter(Boolean)
    .map((word) => (word.includes("/") ? `"${word}"` : word))
    .join(" ");
}

export async function searchCommons(
  query: string,
  wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<CommonsPhoto[]> {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    generator: "search",
    gsrnamespace: "6",
    gsrlimit: String(SEARCH_LIMIT),
    gsrsearch: searchTerms(query) + " filetype:bitmap",
    prop: "imageinfo",
    iiprop: "url|size|mime|extmetadata",
    iiurlwidth: String(PREVIEW_WIDTH),
  });
  for (let attempt = 1; ; attempt++) {
    const response = await wikimedia(API + "?" + params);
    let data;
    try {
      data = JSON.parse(response.data.toString("utf8"));
    } catch {
      // Retry malformed upstream responses just like failed searches.
      data = null;
    }
    if (response.ok && data && !data.error) {
      const pages: { index?: number }[] = data.query?.pages ?? [];
      return pages
        .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
        .flatMap((p) => readPhoto(p) ?? []);
    }
    if (attempt === ATTEMPTS) throw new Error("Photo search is unavailable");
    await wait(RETRY_WAIT_MS * attempt);
  }
}

export async function downloadPhoto(url: string): Promise<Buffer> {
  if (!trusted(url)) throw new Error("Unexpected photo address");
  const response = await wikimedia(url);
  if (!response.ok)
    throw new Error("Photo download returned " + response.status);
  return response.data;
}
