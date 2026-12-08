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
const nextConfig = {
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

export default nextConfig;
