export const MARKDOWN_HOME_PATH = "/index.md";

const KNOWN_PAGES = new Set([
  "/",
  "/products",
  "/blog",
  "/cars",
  "/about",
  "/faq",
  "/contact",
  "/shipping",
  "/returns",
  "/privacy",
  "/terms",
  "/customers-corner",
  "/track-order",
  "/cart",
  "/checkout",
  "/order-confirmation",
  "/login",
  "/review",
  "/share",
  "/unsubscribe",
  "/creators",
  "/creators/paypal",
  "/gifts",
  "/gifts/reminders",
  "/gift-cards",
  "/gift-cards/balance",
  "/gift-cards/confirmation",
  "/gift-cards/print",
  MARKDOWN_HOME_PATH,
]);

const KNOWN_PREFIXES = [
  "/blog/",
  "/cars/",
  "/customers-corner/",
  "/product/",
  "/r/",
  "/c/",
  "/d/",
  "/s/",
  "/account",
  "/auth/",
  "/admin",
  "/api/",
  "/feeds/",
  "/pages/",
  "/policies/",
  "/collections/",
  "/products/",
  "/blogs/",
  "/_next/",
];

function quality(accept: string, type: string): number {
  let best = 0;
  for (const part of accept.split(",")) {
    const [mediaType, ...params] = part.trim().toLowerCase().split(";");
    if (mediaType.trim() !== type) continue;
    const q = params.map((param) => param.trim()).find((param) => param.startsWith("q="));
    const value = q ? Number(q.slice(2)) : 1;
    if (Number.isFinite(value)) best = Math.max(best, value);
  }
  return best;
}

export function prefersMarkdown(accept: string | null): boolean {
  if (!accept) return false;
  const markdown = quality(accept, "text/markdown");
  return markdown > 0 && markdown >= quality(accept, "text/html");
}

export function isKnownPath(pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (KNOWN_PAGES.has(path)) return true;
  if (/\/[^/]+\.[a-z0-9]+$/i.test(path)) return true;
  return KNOWN_PREFIXES.some((prefix) => path.startsWith(prefix) || `${path}/` === prefix);
}

export function markdownNotFound(origin: string, pathname: string): Response {
  const body = [
    "# Page not found",
    "",
    `There is no page at \`${pathname.replace(/`/g, "")}\` on Motor Element.`,
    "",
    `- [Home](${origin}/)`,
    `- [Shop all products](${origin}/products)`,
    `- [Site guide for AI agents](${origin}/llms.txt)`,
    `- [Sitemap](${origin}/sitemap.xml)`,
    "",
  ].join("\n");
  return new Response(body, {
    status: 404,
    headers: { "Content-Type": "text/markdown; charset=utf-8", Vary: "Accept" },
  });
}
