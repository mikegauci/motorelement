import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { PHASE_PRODUCTION_BUILD } from "next/constants.js";
import { withPostHogConfig } from "@posthog/nextjs-config";

const productSlugs = createRequire(import.meta.url)("./lib/shop/productSlugs.json");
const TEE = "/product/custom-car-t-shirt";
const HOODIE = "/product/custom-car-hoodie";
const MUG = "/product/custom-car-mug";
const POSTER = "/product/custom-car-poster";
const CANVAS = "/product/custom-car-canvas-print";
const BUILDS = "/#builds";

// Route old product URLs to current categories without recreating Shopify products.
// Match both Shopify URL forms directly to avoid an extra redirect hop.
const legacyProductRedirects = ["/products", "/collections/:collection/products"].flatMap((base) => [
  [`${base}/:slug(.*hoodie.*)`, HOODIE],
  [`${base}/:slug(.*mug.*)`, MUG],
  [`${base}/:slug(.*canvas.*)`, CANVAS],
  [`${base}/:slug(.*poster.*)`, POSTER],
  [`${base}/:slug(.*(?:t-shirt|long-sleeve|tee).*)`, TEE],
  [`${base}/:slug+`, "/products"],
]);

const shopifyRedirects = [
  ...legacyProductRedirects,
  ["/pages/contact-us", "/contact"],
  ["/pages/faq", "/faq"],
  ["/pages/shipping", "/shipping"],
  ["/pages/ccpa-opt-out", "/privacy"],
  ["/pages/about-us", "/about"],
  ["/pages/about", "/about"],
  ["/pages/contact", "/contact"],
  ["/pages/customers-corner", "/customers-corner"],
  ["/pages/owners-rides", BUILDS],
  ["/pages/design-your-own-apparel", TEE],
  ["/pages/design-your-own-artwork", "/products"],
  ["/pages/custom-art", "/products"],
  ["/pages/custom-apparel", TEE],
  ["/pages/custom-car-apparel", TEE],
  ["/pages/custom-car-appare;", TEE],
  ["/pages/privacy-policy", "/privacy"],
  ["/pages/sponsorship", "/contact"],
  ["/pages/sponsorships", "/contact"],
  ["/pages/affiliation", "/contact"],
  ["/pages/profile-edit", "/account"],
  ["/pages", "/products"],
  ["/pages/:slug+", "/products"],
  ["/policies/refund-policy", "/returns"],
  ["/policies/shipping-policy", "/shipping"],
  ["/policies/privacy-policy", "/privacy"],
  ["/policies/terms-of-service", "/terms"],
  ["/policies/contact-information", "/contact"],
  ["/policies/:slug+", "/terms"],
  ["/collections/customers-corner-:rest", "/customers-corner"],
  ["/collections/t-shirts", TEE],
  ["/collections/long-sleeves", TEE],
  ["/collections/hoodies", HOODIE],
  ["/collections/custom-mugs", MUG],
  ["/collections/mugs", MUG],
  ["/collections/:slug(.*canvas.*)", CANVAS],
  ["/collections/:slug(.*poster.*)", POSTER],
  ["/collections/customers-corner", "/customers-corner"],
  ["/collections/customers-collection", "/customers-corner"],
  ["/collections/sponsorships", "/contact"],
  ["/collections/:slug+", "/products"],
  ["/custom-car-art", "/products"],
  ["/owners-rides", BUILDS],
  ["/sponsorship", "/contact"],
  ["/sponsirship", "/contact"],
  ["/motorelement.goaffpro.com/login", "/contact"],
  ["/account/:path((?!creator$).+)", "/account"],
  ["/blogs/:slug*", "/"],
  ["/collections", "/products"],
];

const posthogIngestHost = (process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com").replace(/\/$/, "");
const posthogAssetsHost = posthogIngestHost.replace(/^https:\/\/(\w+)\.i\./, "https://$1-assets.i.");

/** @type {import('next').NextConfig} */
const baseConfig = {
  skipTrailingSlashRedirect: true,
  async rewrites() {
    return [
      { source: "/m-relay/static/:path*", destination: `${posthogAssetsHost}/static/:path*` },
      { source: "/m-relay/array/:path*", destination: `${posthogAssetsHost}/array/:path*` },
      { source: "/m-relay/:path*", destination: `${posthogIngestHost}/:path*` },
    ];
  },
  poweredByHeader: false,
  outputFileTracingIncludes: { "/images/cars/*": ["./lib/cars/civic/*.webp"], ...Object.fromEntries(["/api/admin/blog", "/api/cron/blog-showcase", "/api/cron/blog-post"].map((route) => [route, ["./public/presets/**/*.png", "./public/fonts/*", "./public/style-reference/*", "./public/images/mockups/**/*"]])), "/api/generate": ["./public/style-reference/*"], "/blog/*/cover": ["./public/images/hero-img2.jpg", "./public/images/catalog/*.webp", "./public/images/gallery/builds/*.jpg"], "/api/shared-designs": ["./public/images/share/*.png"], "/s/*/preview.jpg": ["./public/images/share/*.png"], "/customers-corner/images/*/*": ["./public/images/mockups/{t-shirt,hoodie,poster,canvas}/*"] },
  outputFileTracingExcludes: { "/*": [".next/server/**/*.map"] },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "Strict-Transport-Security", value: "max-age=31536000" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
        { key: "Content-Security-Policy-Report-Only", value: "default-src 'self'; script-src 'self' https://www.googletagmanager.com https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' https: blob: data:; connect-src 'self' https:; frame-src https://challenges.cloudflare.com; report-uri /api/csp" },
      ],
    }];
  },
  async redirects() {
    const renamed = Object.entries(productSlugs).map(([from, to]) => [
      `/product/${from}`,
      `/product/${to}`,
    ]);
    return [...renamed, ...shopifyRedirects].map(([source, destination]) => ({
      source,
      destination,
      statusCode: 301,
    }));
  },
  images: {
    qualities: [60, 70, 75, 80, 85, 90, 95, 100],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
      {
        protocol: "https",
        hostname: "images-api.printify.com",
      },
      {
        protocol: "https",
        hostname: "images.printify.com",
        pathname: "/**",
      },
    ],
  },
};

async function validateEnvForBuild() {
  const { default: createJiti } = await import("jiti");
  const jiti = createJiti(fileURLToPath(import.meta.url));
  jiti("./lib/env.ts").validateEnv();
}

async function nextConfig(phase) {
  if (phase === PHASE_PRODUCTION_BUILD) await validateEnvForBuild();
  return baseConfig;
}

const posthogSourceMaps =
  process.env.POSTHOG_PERSONAL_API_KEY && process.env.POSTHOG_PROJECT_ID
    ? {
        personalApiKey: process.env.POSTHOG_PERSONAL_API_KEY,
        projectId: process.env.POSTHOG_PROJECT_ID,
        host: process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com",
        sourcemaps: {
          enabled: true,
          releaseName: "motorelement",
          deleteAfterUpload: true,
        },
      }
    : null;

export default posthogSourceMaps
  ? withPostHogConfig(nextConfig, posthogSourceMaps)
  : nextConfig;
