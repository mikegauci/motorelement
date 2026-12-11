import { fileURLToPath } from "node:url";
import { PHASE_PRODUCTION_BUILD } from "next/constants.js";
import { withPostHogConfig } from "@posthog/nextjs-config";

const TEE = "/product/classic-tee";
const HOODIE = "/product/heavyweight-hoodie";
const MUG = "/product/ceramic-mug";
const BUILDS = "/#builds";

const shopifyRedirects = [
  ["/pages/contact-us", "/contact"],
  ["/pages/faq", "/faq"],
  ["/pages/shipping", "/shipping"],
  ["/pages/ccpa-opt-out", "/privacy"],
  ["/pages/customers-corner", "/customers-corner"],
  ["/pages/owners-rides", BUILDS],
  ["/pages/design-your-own-apparel", TEE],
  ["/pages/design-your-own-artwork", TEE],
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
  ["/collections/:collection/products/:slug", "/products/:slug"],
  ["/collections/:slug+", "/products"],
  ["/products/:slug(.*hoodie.*)", HOODIE],
  ["/products/:slug(.*mug.*)", MUG],
  ["/products/:slug(.*(?:t-shirt|long-sleeve|tee).*)", TEE],
  ["/products/:slug+", "/products"],
  ["/blogs/:slug*", "/"],
  ["/collections", "/products"],
];

/** @type {import('next').NextConfig} */
const baseConfig = {
  experimental: {
    instrumentationHook: true,
  },
  async redirects() {
    return shopifyRedirects.map(([source, destination]) => ({
      source,
      destination,
      statusCode: 301,
    }));
  },
  images: {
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
